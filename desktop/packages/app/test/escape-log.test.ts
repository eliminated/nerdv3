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
}

function harness(initial: ActiveSessionSnapshot | null = snap()): Harness {
  let session = initial;
  let clock = T0;
  let writesFail = false;
  const events: string[] = [];
  const deps: EscapeDeps = {
    snapshot: () => session,
    logEscape: async (a) => {
      if (writesFail) throw new Error('disk full');
      events.push(`write:${a.kind}:${a.sessionId}:${String(a.durationS)}`);
      return Promise.resolve();
    },
    push: (kind) => events.push(`push:${kind}`),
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

  // The focus that comes back with the unlock must NOT close it early…
  await h.watcher.windowFocused();
  expect(h.events, 'the unlock owns this absence').toEqual([]);

  await h.watcher.screenUnlocked();
  // …and the duration runs from the BLUR, which is when the user actually left.
  expect(h.events).toEqual(['write:device_locked:sess-1:30', 'push:device_locked']);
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
   */
  const h = harness();
  h.failWrites();
  h.watcher.windowBlurred();
  h.advance(5_000);
  await expect(h.watcher.windowFocused()).rejects.toThrow('disk full');
  expect(h.events, 'no doorbell for a row that does not exist').toEqual([]);

  // The watcher is not stuck: the next absence is attempted normally.
  h.watcher.windowBlurred();
  h.advance(5_000);
  await expect(h.watcher.windowFocused()).rejects.toThrow('disk full');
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

test('a backwards clock cannot produce a negative duration', async () => {
  // The wall clock is not monotonic — an NTP correction mid-absence would
  // otherwise store a negative, which no CHECK constraint would catch. Same
  // reason `pauseSpanSeconds` clamps. Fails if the clamp is dropped: the write
  // is refused by rules.ts and the row is lost.
  const h = harness();
  h.watcher.windowBlurred();
  h.advance(-60_000);
  await h.watcher.windowFocused();
  expect(h.events, 'below the floor once clamped to zero').toEqual([]);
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
  const imports = [...source.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
  expect(imports.filter((s) => s?.startsWith('node:'))).toEqual([]);
  expect(imports.filter((s) => s === 'electron')).toEqual([]);
  // Type-only imports from core are fine (the snapshot type); runtime ones are not.
  const coreRuntime = [...source.matchAll(/^import\s+(?!type)[^;]*from\s+['"]@nerdyapp\/core/gm)];
  expect(coreRuntime).toEqual([]);
});
