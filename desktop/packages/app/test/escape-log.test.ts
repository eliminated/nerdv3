import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { expect, test } from 'vitest';

import { KINDS } from '@nerdyapp/core/rules';

import {
  ESCAPE_KINDS,
  EscapeWatcher,
  MIN_AWAY_MS,
  type EscapeDeps,
} from '../src/main/escape-log.js';

import type { ActiveSessionSnapshot } from '@nerdyapp/core';

/**
 * The escape log, tested as a state machine over one absence.
 *
 * The file-level failure sentence: these fail if a row is ever written for an
 * absence that has not COMPLETED, if one absence produces anything other than
 * one row, or if a row can land on a session other than the one the user
 * actually left. That is decision E4, and it is the same append-only
 * one-row-per-completed-event law the pause log obeys — the law the Phase 2
 * duplicate-row bug broke.
 *
 * Writes and pushes are recorded in ONE list, so the ordering between them is
 * assertable rather than assumed.
 */

const T0 = 1_700_000_000_000;

function snap(overrides: Partial<ActiveSessionSnapshot> = {}): ActiveSessionSnapshot {
  return {
    id: 'sess-1',
    subjectId: 'subj-1',
    mode: 'focused',
    startedAtMs: T0,
    accumulatedPauseMs: 0,
    pauseStartedAtMs: null,
    ...overrides,
  };
}

interface Harness {
  watcher: EscapeWatcher;
  events: string[];
  setSession: (s: ActiveSessionSnapshot | null) => void;
  advance: (ms: number) => void;
  failWrites: () => void;
  /**
   * Lets writes succeed again.
   *
   * Load-bearing, not convenience: without it the failure test could not fail.
   * A one-way `failWrites` means every later absence rejects too, so a watcher
   * left permanently wedged by a rejected write is indistinguishable from a
   * healthy one — an independent review proved the wedge mutation passed.
   */
  healWrites: () => void;
  /** The window's foreground state, which the watcher reads rather than infers. */
  setFocused: (on: boolean) => void;
}

function harness(initial: ActiveSessionSnapshot | null = snap()): Harness {
  let session = initial;
  let clock = T0;
  let writesFail = false;
  let focused = true;
  const events: string[] = [];
  const deps: EscapeDeps = {
    snapshot: () => session,
    logEscape: async (a) => {
      if (writesFail) throw new Error('disk full');
      events.push(`write:${a.kind}:${a.sessionId}:${String(a.durationS)}`);
      return Promise.resolve();
    },
    push: (kind) => events.push(`push:${kind}`),
    isWindowFocused: () => focused,
    now: () => new Date(clock),
  };
  return {
    watcher: new EscapeWatcher(deps),
    events,
    setSession: (s) => {
      session = s;
    },
    advance: (ms) => {
      clock += ms;
    },
    failWrites: () => {
      writesFail = true;
    },
    healWrites: () => {
      writesFail = false;
    },
    setFocused: (on) => {
      focused = on;
    },
  };
}

test('a blur and a return write one row, on the RETURN, with the span it lasted', async () => {
  // The mirror of the one-row-per-completed-pause law (E4). Fails if a row is
  // written on blur — an insert-then-update shape breaks the append-only
  // guarantee the union-dedup sync strategy relies on (V3 spec §4.4) — or if
  // the duration comes from anywhere but the span.
  const h = harness();
  h.watcher.windowBlurred();
  expect(h.events, 'nothing while the absence is still in progress').toEqual([]);

  h.advance(37_000);
  await h.watcher.windowFocused();
  expect(h.events).toEqual(['write:app_switch:sess-1:37', 'push:app_switch']);
});

test('a plain session writes nothing (E3)', () => {
  // Fails if the mode gate is dropped: every Normal session would have its
  // comings and goings recorded, which the Tier-1 scope never asked for and
  // which the mode prompt does not warn about.
  const h = harness(snap({ mode: 'plain' }));
  h.watcher.windowBlurred();
  h.advance(37_000);
  void h.watcher.windowFocused();
  expect(h.events).toEqual([]);
});

test('a PAUSED session writes nothing (E4)', () => {
  // A paused user is expected to leave. Fails if the pause gate is dropped:
  // every coffee break would log a switch-away on top of its own pause row,
  // counting one span twice in a log that can never be corrected.
  const h = harness(snap({ pauseStartedAtMs: T0 + 1_000 }));
  h.watcher.windowBlurred();
  h.advance(37_000);
  void h.watcher.windowFocused();
  expect(h.events).toEqual([]);
});

test('with no live session, nothing is written', () => {
  // Fails if the watcher writes against a session id it does not have — there
  // is no id to write against, and inventing one is how a row lands on the
  // wrong session.
  const h = harness(null);
  h.watcher.windowBlurred();
  h.advance(37_000);
  void h.watcher.windowFocused();
  expect(h.events).toEqual([]);
});

test('a switch-away shorter than the floor is not an interruption', async () => {
  // Spec §7 risk 2, and DELIBERATELY not decision E1's `N`. Fails if the
  // debounce is dropped: a Win+Tab flick, a screenshot tool taking focus for a
  // frame, a toast — each would land a row, and the escape data E1 has to be
  // chosen from would be mostly noise.
  const h = harness();
  h.watcher.windowBlurred();
  h.advance(MIN_AWAY_MS - 1);
  await h.watcher.windowFocused();
  expect(h.events).toEqual([]);
});

test('a second blur while already away does not restart the clock', async () => {
  // Fails if `begin` is not idempotent: a burst of blurs would measure the
  // absence from the last one, so a ten-minute escape could be recorded as a
  // two-second one.
  const h = harness();
  h.watcher.windowBlurred();
  h.advance(30_000);
  h.watcher.windowBlurred();
  h.advance(10_000);
  await h.watcher.windowFocused();
  expect(h.events).toEqual(['write:app_switch:sess-1:40', 'push:app_switch']);
});

test('a return with no absence open writes nothing', async () => {
  // Fails if focus writes unconditionally: the window regains focus at launch
  // and after every dialog, and each would append a zero-length escape.
  const h = harness();
  await h.watcher.windowFocused();
  await h.watcher.screenUnlocked();
  expect(h.events).toEqual([]);
});

test('locking and unlocking the screen writes one device_locked row', async () => {
  // The second kind, same completed-event shape. Fails if the lock/unlock pair
  // is unwired, or if it borrows `app_switch`'s label.
  const h = harness();
  h.watcher.screenLocked();
  h.advance(90_000);
  await h.watcher.screenUnlocked();
  expect(h.events).toEqual(['write:device_locked:sess-1:90', 'push:device_locked']);
});

test('locking the screen writes ONE row, not one per signal', async () => {
  /*
   * Windows blurs the window when it locks, so the naive shape — two
   * independent trackers — writes an `app_switch` AND a `device_locked` for a
   * single walk away, inflating a log Phase 5 will weight.
   *
   * Fails if the lock does not take over the absence the blur opened, and
   * fails again if it takes it over but resets the start: the user left when
   * they left, not when the lock screen appeared.
   */
  const h = harness();
  h.watcher.windowBlurred();
  h.advance(500);
  h.watcher.screenLocked();
  h.advance(29_500);

  await h.watcher.screenUnlocked();
  // The duration runs from the BLUR, which is when the user actually left.
  expect(h.events).toEqual(['write:device_locked:sess-1:30', 'push:device_locked']);

  // And the focus that arrives with the unlock adds nothing.
  await h.watcher.windowFocused();
  expect(h.events).toHaveLength(2);
});

test('whichever return signal lands FIRST closes the absence, and the kind survives', async () => {
  /*
   * Windows does not promise whether `focus` or `unlock-screen` arrives first.
   * The earlier rule — each kind closed only by its own signal — swallowed a
   * real escape when the focus won the race: the absence stayed open, so the
   * alt-tab that followed found `begin` refusing, and five minutes away
   * produced no row at all.
   *
   * Fails if `windowFocused` goes back to ignoring a `device_locked` absence,
   * and fails differently if closing on focus relabels the row `app_switch` —
   * the kind is decided by how an absence STARTED, never by how it ended.
   */
  const h = harness();
  h.watcher.screenLocked();
  h.advance(600_000);

  await h.watcher.windowFocused();
  expect(h.events).toEqual(['write:device_locked:sess-1:600', 'push:device_locked']);

  // The late unlock finds nothing to do…
  await h.watcher.screenUnlocked();
  expect(h.events).toHaveLength(2);

  // …and the watcher is re-armed, so the next escape IS recorded.
  h.watcher.windowBlurred();
  h.advance(300_000);
  await h.watcher.windowFocused();
  expect(h.events).toEqual([
    'write:device_locked:sess-1:600',
    'push:device_locked',
    'write:app_switch:sess-1:300',
    'push:app_switch',
  ]);
});

test('a lock with no unlock does not wedge the watcher for the rest of the session', async () => {
  // Fast user switching, a screensaver, a missed event on resume from sleep:
  // `lock-screen` can arrive with no `unlock-screen` behind it. Fails if only
  // the unlock can close a device_locked absence — every later escape in the
  // session would be swallowed by `begin`, silently, with nothing on screen to
  // say the log had stopped recording.
  const h = harness();
  h.watcher.screenLocked();
  h.advance(120_000);
  await h.watcher.windowFocused();

  h.watcher.windowBlurred();
  h.advance(60_000);
  await h.watcher.windowFocused();
  expect(h.events.filter((e) => e.startsWith('write:'))).toEqual([
    'write:device_locked:sess-1:120',
    'write:app_switch:sess-1:60',
  ]);
});

test('unlocking into ANOTHER application keeps recording the absence', async () => {
  /*
   * The machine arms on a `blur`, and a window that never regained focus will
   * never fire another one. So if the unlock lands while the window is still in
   * the background, there is no edge left to start the next absence on: the
   * user unlocks, goes straight to something else, stays there twenty minutes,
   * and the log records the lock and then nothing.
   *
   * Fails if `screenUnlocked` stops reading the window's actual foreground
   * state — which is the one place in this module where an edge is not enough.
   */
  const h = harness();
  h.watcher.screenLocked();
  h.advance(60_000);
  h.setFocused(false); // unlocked into something that is not this app
  await h.watcher.screenUnlocked();
  expect(h.events).toEqual(['write:device_locked:sess-1:60', 'push:device_locked']);

  // The fresh absence started at the unlock, not at the lock.
  h.advance(1_200_000);
  h.setFocused(true);
  await h.watcher.windowFocused();
  expect(h.events.slice(2)).toEqual(['write:app_switch:sess-1:1200', 'push:app_switch']);
});

test('the app taking the foreground itself is not an escape', async () => {
  /*
   * The DND deep link and the backup save dialog both put another window in
   * front of this one, from buttons the app shows DURING a focused session.
   * Logging those would record an escape every time the user followed the
   * app's own advice — systematically, in an append-only log that is the
   * dataset decision E1's `N` must be chosen from.
   *
   * Fails if the mute is dropped, and fails the other way if it latches: the
   * second, genuine switch-away below must still be recorded.
   */
  const h = harness();
  h.watcher.expectOwnForegroundChange();
  h.watcher.windowBlurred();
  h.advance(45_000);
  await h.watcher.windowFocused();
  expect(h.events, 'the app sent them there').toEqual([]);

  h.watcher.windowBlurred();
  h.advance(45_000);
  await h.watcher.windowFocused();
  expect(h.events, 'the mute covers exactly one departure').toEqual([
    'write:app_switch:sess-1:45',
    'push:app_switch',
  ]);
});

test('a session that ends while the user is away still gets its row (E4)', async () => {
  // "If the session ends first, the row is written at end with the duration up
  // to that point." Fails if the reconcile drops the open absence — the escape
  // that ended the session would be the one escape never recorded.
  const h = harness();
  h.watcher.windowBlurred();
  h.advance(12_000);
  h.setSession(null);
  await h.watcher.sync(null);
  expect(h.events).toEqual(['write:app_switch:sess-1:12', 'push:app_switch']);
});

test('a session that PAUSES while away writes nothing', async () => {
  // The pause row already accounts for that span. Fails if the discard becomes
  // a flush: one absence counted twice, under two kinds, appended to a log that
  // is never updated afterwards.
  const h = harness();
  h.watcher.windowBlurred();
  h.advance(12_000);
  const paused = snap({ pauseStartedAtMs: T0 + 12_000 });
  h.setSession(paused);
  await h.watcher.sync(paused);
  expect(h.events).toEqual([]);

  // And it is genuinely gone, not merely deferred: the return writes nothing.
  h.advance(12_000);
  await h.watcher.windowFocused();
  expect(h.events).toEqual([]);
});

test('a reconcile that changes nothing for us leaves the absence open', async () => {
  // `afterSessionMutation` fires on every session mutation, including ones that
  // have nothing to do with the absence. Fails if sync flushes unconditionally:
  // a still-running session would get a row while the user is still away, which
  // is the incomplete-event write E4 forbids.
  const h = harness();
  h.watcher.windowBlurred();
  h.advance(12_000);
  await h.watcher.sync(snap());
  expect(h.events).toEqual([]);

  h.advance(8_000);
  await h.watcher.windowFocused();
  expect(h.events).toEqual(['write:app_switch:sess-1:20', 'push:app_switch']);
});

test('a new session does not inherit the previous session\'s absence', async () => {
  // The row lands on the session the user actually left, not on whatever is
  // live when they come back — the P32A prompt-binding defect in the other
  // direction, and a plain session can never legitimately carry an escape (E3).
  const h = harness();
  h.watcher.windowBlurred();
  h.advance(12_000);

  const next = snap({ id: 'sess-2' });
  h.setSession(next);
  await h.watcher.sync(next);
  expect(h.events, 'flushed against the session it started on').toEqual([
    'write:app_switch:sess-1:12',
    'push:app_switch',
  ]);

  h.advance(5_000);
  await h.watcher.windowFocused();
  expect(h.events, 'and the new session did not inherit it').toHaveLength(2);
});

test('the doorbell rings only AFTER the row is written', async () => {
  // Fails if the push moves before the await: the renderer re-reads on the
  // doorbell, so it would read ahead of the write and cache a session detail
  // without the row it was just told about — freshness inverted.
  const h = harness();
  h.watcher.windowBlurred();
  h.advance(5_000);
  await h.watcher.windowFocused();
  expect(h.events).toEqual(['write:app_switch:sess-1:5', 'push:app_switch']);
});

test('a failed write rings no doorbell and does not wedge the watcher', async () => {
  /*
   * Fail open, applied to bookkeeping: a rejected insert costs a row we regret,
   * never a watcher that has stopped working.
   *
   * Fails if `away` is cleared AFTER the await — one rejected write would leave
   * the watcher permanently "away", so every later escape in that session, and
   * every session after it, would go unrecorded with nothing on screen to say so.
   *
   * ⚠️ THE HEAL IS WHAT MAKES THIS FALSIFIABLE. The first version kept writes
   * failing forever, so both halves rejected either way and `events` stayed
   * empty either way — an independent review demonstrated that the wedge
   * mutation passed it. The wedge is only visible once a LATER write can
   * succeed, and only if its duration proves it belongs to a FRESH absence
   * rather than the stuck one.
   */
  const h = harness();
  h.failWrites();
  h.watcher.windowBlurred();
  h.advance(5_000);
  await expect(h.watcher.windowFocused()).rejects.toThrow('disk full');
  expect(h.events, 'no doorbell for a row that does not exist').toEqual([]);

  // The disk recovers. The next absence must be a NEW one: 8 seconds, measured
  // from this blur — a wedged watcher would still be holding the first, and
  // would report 13.
  h.healWrites();
  h.watcher.windowBlurred();
  h.advance(8_000);
  await h.watcher.windowFocused();
  expect(h.events).toEqual(['write:app_switch:sess-1:8', 'push:app_switch']);
});

test('an absurdly long absence is capped, not dropped', async () => {
  // `rules.ts` refuses anything past a day, and this write is fire-and-forget
  // from an event handler, so a refusal is a silently lost row. Fails if the
  // raw span is passed through: assertDurationS throws and nothing is recorded
  // for a session the user genuinely abandoned.
  const h = harness();
  h.watcher.windowBlurred();
  h.advance(30 * 60 * 60 * 1000);
  await h.watcher.windowFocused();
  expect(h.events).toEqual(['write:app_switch:sess-1:86400', 'push:app_switch']);
});

test('a backwards clock writes nothing rather than a negative duration', async () => {
  /*
   * The wall clock is not monotonic: an NTP correction mid-absence yields a
   * negative span, which no CHECK constraint would catch.
   *
   * ⚠️ WHAT REJECTS IT IS THE FLOOR, NOT THE CLAMP — recorded because the
   * previous version of this test claimed otherwise. `ms < MIN_AWAY_MS` returns
   * for anything under a second, negatives included, so `Math.max(0, …)` in
   * `write` is unreachable and deleting it leaves this green. A review probed
   * exactly that. The clamp is kept for the day D2 lowers the floor; this test
   * pins only the outcome, which is that no row is written.
   */
  const h = harness();
  h.watcher.windowBlurred();
  h.advance(-60_000);
  await h.watcher.windowFocused();
  expect(h.events).toEqual([]);
});

test("the kinds this module can write are inside core's closed vocabulary", () => {
  // `rules.ts` names this module's job as the realistic accident: "Phase 3's
  // window watcher writing kind: app_switch_${slug(appName)}". The union type
  // stops that at compile time; this stops a union member core has never heard
  // of, which would be refused at the write and at the push.
  for (const kind of ESCAPE_KINDS) expect(KINDS.has(kind)).toBe(true);
  expect([...ESCAPE_KINDS]).toEqual(['app_switch', 'device_locked']);
});

test('the module keeps no state outside itself: no fs, no electron, no core runtime', () => {
  // Same guard as focused-mode.test.ts, for the same reason: absence state is
  // in memory, so process death releases it, and an import is how that quietly
  // stops being true. `electron` is excluded so the window and powerMonitor
  // come IN through the deps — which is what makes every ordering above
  // testable without a window.
  const source = readFileSync(
    fileURLToPath(new URL('../src/main/escape-log.ts', import.meta.url)),
    'utf8',
  );
  /*
   * The pattern is borrowed verbatim from `import-isolation.test.ts`, and the
   * reason is recorded there: a `from`-only pattern sees neither the bare
   * side-effect form (`import 'electron'`) nor the DYNAMIC one
   * (`await import('node:fs')`), and a dynamic import behind a condition
   * "walked past every assertion in this file" the last time this guard was
   * written the weak way. A review found this copy had regressed to the weak
   * pattern; matching `electron` as a PREFIX rather than by equality closes the
   * `electron/main` and `electron/common` subpaths too.
   */
  const imports = [
    ...source.matchAll(/(?:from|import|require)\s*\(?\s*['"]([^'"]+)['"]/g),
  ].map((m) => m[1] ?? '');
  expect(imports.filter((s) => s.startsWith('node:'))).toEqual([]);
  expect(imports.filter((s) => s === 'electron' || s.startsWith('electron/'))).toEqual([]);
  // Type-only imports from core are fine (the snapshot type); runtime ones are not.
  const coreRuntime = [...source.matchAll(/^import\s+(?!type)[^;]*from\s+['"]@nerdyapp\/core/gm)];
  expect(coreRuntime).toEqual([]);
});
