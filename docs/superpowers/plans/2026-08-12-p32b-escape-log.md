# P32B — the escape log: Implementation Plan

> **STATUS: implemented, and the plan below is the pre-review version.** Five things changed
> during execution, all recorded in the PR and the handoff. Read these before treating any
> section below as current:
>
> 1. **F1/F2 answered by Isaac:** `device_locked` is focused-only; the return prompt greets an
>    `app_switch` only.
> 2. **"Each kind is closed only by its own signal" was WRONG and is gone.** The review broke it
>    twice (a lock with no unlock wedged the watcher; a focus beating the unlock swallowed the
>    next real escape). The rule is now **the first return signal wins**, with the kind decided by
>    how the absence started.
> 3. **Two new behaviours the plan did not anticipate:** `screenUnlocked` re-arms when the window
>    is not in the foreground (an edge machine needs the level read exactly once), and
>    `expectOwnForegroundChange()` mutes the blur caused by the app's own DND link and save
>    dialog — otherwise following the app's own advice logged a false escape.
> 4. **The store subscribes at construction**, rather than forwarding `onSessionEvent` through:
>    the planned shape made freshness conditional on a view being mounted.
> 5. **Three tests named in this plan could not fail** for the property they named and were
>    rewritten (the wedge test, the duration-clamp test, the survey-suppression test).

> **For agentic workers:** hybrid mode (Isaac's standing choice): inline execution, with **one
> dedicated independent review target — the absence state machine (Task 1)** — dispatched before
> the PR merges. Steps use checkbox syntax for tracking. Spec:
> [`../specs/2026-08-11-p32-focused-mode-design.md`](../specs/2026-08-11-p32-focused-mode-design.md)
> §3 (P32B); decisions E1–E6 are settled there and are not re-litigated here.

**Goal:** the escapes a focused session actually contains become rows — one per *completed*
absence, written on return, carrying a real duration and never an identity — and the renderer
learns about them through the doorbell P32A opened, rather than by re-querying on a timer.

**Branch:** `feat/p32b-escape-log`, PR into `main`, squash merge.

## Global constraints

- **Zero schema changes.** `interruptions` already carries `kind`, `occurred_at`, `duration_s`,
  `blocked`. Schema v1 is frozen; this slice is not even additive.
- **Zero new IPC surface.** `CHANNELS` stays at **17**, `EVENTS` stays at **1**. The escapes are
  written *by main*, and the renderer is told through the doorbell that already exists. If this
  plan ever needs a new channel, that is a signal the design went wrong — nothing here is a
  renderer capability.
- **`kind` is a closed set and this slice is the caller `rules.ts` warns about.** The watcher's
  kinds are a **union type** (`'app_switch' | 'device_locked'`), so widening is a deliberate edit
  in front of a reviewer; `pushSessionEvent` asserts the set at the push, and
  `logSessionEvent` asserts it at the write. **`detail` stays written by nothing** — nothing in
  this slice carries information beyond kind + duration + blocked.
- **`SessionController` is NOT touched**, for the same reason P32A did not touch it: the watcher
  reconciles from the IPC boundary, the way `FocusedModeController` already does.
- **Fail open** (`focus-enforcement.md` §2.1/§2.3). Nothing here can block a close, and nothing
  here can be blocked *on*: every write is fire-and-forget from an event handler, every rejection
  is caught and logged, and absence state is one in-memory field released by process death.
- **No `idle_timeout`.** It is P32C, gated on decision E1 and on the data this slice produces.
  Do not add `getSystemIdleTime` polling, and do not pick an `N`.
- **No Do-Not-Disturb work.** R1 answered that; the deep link shipped in P32A.
- Every test names the change that would make it fail; every guard is seen red **and the failure
  output is read to confirm it failed on the assertion, not on a build error** (two probes last
  session "passed" because the edit never reached the code).

## ⚠️ Two decisions for Isaac before Task 1 (recommendations inline; neither is expensive to flip)

- **F1 — is `device_locked` focused-only, or written in every mode?** The spec fixes
  `app_switch` as focused-only (E3/E4) but is silent on `device_locked`.
  `focus-enforcement.md` §7's table gives it no mode qualifier and its preamble argues the log is
  written "in all modes" so the cross-mode comparison has a plain-mode baseline.
  **Recommendation: focused-only, mirroring `app_switch`.** One gate, one law, one set of tests;
  widening later is a one-line change with no schema consequence, and P32B's job is Tier-1
  focused mode, not plain-mode telemetry. The plan below implements focused-only.
- **F2 — does the return prompt appear after an unlock, or only after an app switch?** Spec §3
  attaches the prompt to `app_switch` only. **Recommendation: `app_switch` only**, as written —
  it is the reflexive escape the prompt exists to interrupt, whereas returning from a locked
  screen is already a deliberate act. One `if` if we change our minds.

**Also flagged, not a decision:** `focus-enforcement.md` §7 says the log is written in all modes,
while the P32 spec scopes `app_switch` to focused sessions. I am following the spec. When Phase 5
wants the cross-mode baseline §7 promises, that gap will need answering — it is not answered here,
and it should not be quietly forgotten.

## File structure

**Created**

| File | Responsibility |
|---|---|
| `app/src/main/escape-log.ts` | `EscapeWatcher` + `EscapeKind` — the absence state machine, pure |
| `app/test/escape-log.test.ts` | the absence law, the debounce, the import guard |
| `ui/src/session/ReturnPrompt.vue` | the one-interaction welcome-back dialog |
| `ui/test/session/return-prompt.test.ts` | its own rules |
| `ui/test/session/return-flow.test.ts` | the shell-level flow, budget and suppression included |

**Modified**

| File | Change |
|---|---|
| `app/src/main/index.ts` | real wiring: `blur`/`focus`, `powerMonitor` lock/unlock, the reconcile call, smoke extensions |
| `ui/src/data/store.ts` | the **push row of the invalidation map**, as data |
| `ui/src/shell/AppShell.vue` | `pendingReturn`, its suppression rules, the prompt |
| `ui/test/data/store.test.ts` | the read-counting tests for the push row |

**Untouched, deliberately:** `shared/ipc.ts`, `preload/api.ts`, `main/ipc.ts`,
`ui/src/index.ts` (it exports `AppRoot`, not dialogs — `ExitPrompt` is not exported either, and
`ReturnPrompt` has no reason to be), `ui/src/data/gateway.ts`, `ui/test/support/fake-gateway.ts`
(`emitSessionEvent` already exists), `core/src/data/rules.ts`, `core/src/db/schema.sql`,
`SessionController`, `ExitController`, `FocusedModeController`.

---

### Task 1: `EscapeWatcher` — the absence state machine, pure

The whole of the E4 law lives in one module with no Electron in it, so every ordering is testable
without a window — the same shape that made `FocusedModeController` and `ExitController`
reviewable.

- [ ] Write the failing tests first (`app/test/escape-log.test.ts`, node env, fake deps recording
  writes and pushes in order). The table, each row named by its failure:

  | # | Test | Fails if… |
  |---|---|---|
  | 1 | a blur and a return write **one** `app_switch` row with the span's real duration | the row is written on blur (insert-then-update), or the duration is measured from the return rather than the span |
  | 2 | nothing is written while the switch-away is still in progress | the one-row-per-**completed**-event law is broken, exactly as the Phase-2 duplicate-pause bug broke it |
  | 3 | a plain session writes nothing (E3) | the mode gate is dropped — every Normal session would be surveilled for leaving |
  | 4 | a **paused** session writes nothing (E4) | the pause gate is dropped: every coffee break logs a switch-away *on top of* its own pause row, double-counting one span |
  | 5 | with no live session, nothing is written | the watcher writes against a session id it does not have |
  | 6 | an absence under the floor is not an interruption | the debounce is dropped — Win+Tab flicker and screenshot tools fill the log with noise the E1 decision has to be made from |
  | 7 | a second blur while already away does not restart the clock | `begin` is not idempotent: a burst of blurs would measure the absence from the last one |
  | 8 | a return with no absence open writes nothing | focus writes unconditionally |
  | 9 | lock → unlock writes one `device_locked` row | the second kind is unwired |
  | 10 | a lock that follows the blur it caused writes **one** row, as `device_locked` | the two are tracked independently — locking the screen blurs the window, so one walk away would be logged twice |
  | 11 | the focus that accompanies an unlock does not close the absence early | `windowFocused` closes a `device_locked` absence: the row lands under the wrong kind and the unlock then writes nothing |
  | 12 | a session that **ends** while away still gets its row (E4) | the flush is dropped and an absence that outlives its session vanishes |
  | 13 | a session that **pauses** while away writes nothing | the discard becomes a flush, and one span is counted twice under two kinds |
  | 14 | a new session does not inherit the previous session's absence | the row lands on whatever is live at return time rather than on the session it started on (the P32A prompt-binding defect, in the other direction) |
  | 15 | the doorbell rings only **after** the row is written | the push moves before the await: the renderer re-reads ahead of the write and caches a detail without the row — freshness inverted |
  | 16 | a failed write rings no doorbell and does not wedge the watcher | `away` is cleared after the await, leaving the watcher stuck away forever after one rejected insert |
  | 17 | an absurdly long absence is **capped, not dropped** | the raw span reaches `rules.ts`, which refuses anything past a day — and this write is fire-and-forget, so the row is silently lost |
  | 18 | every `ESCAPE_KINDS` member is in core's `KINDS` | a kind is added here that `rules.ts` does not know — the exact accident `rules.ts` names |
  | 19 | the module imports no `node:*`, no `electron`, no core runtime | "in-memory only" quietly becomes "persisted", or the watcher reaches for the window directly |

  Test scaffolding (mirrors `exit-friction.test.ts`'s harness):

  ```ts
  import { readFileSync } from 'node:fs';
  import { fileURLToPath } from 'node:url';

  import { expect, test } from 'vitest';

  import { KINDS } from '@nerdyapp/core/rules';

  import { ESCAPE_KINDS, EscapeWatcher, MIN_AWAY_MS, type EscapeDeps } from '../src/main/escape-log.js';

  import type { ActiveSessionSnapshot } from '@nerdyapp/core';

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
    /** Writes and pushes in ONE list, so ordering between them is assertable. */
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
      },
      push: (kind) => events.push(`push:${kind}`),
      now: () => new Date(clock),
    };
    return {
      watcher: new EscapeWatcher(deps),
      events,
      setSession: (s) => { session = s; },
      advance: (ms) => { clock += ms; },
      failWrites: () => { writesFail = true; },
    };
  }
  ```

  The load-bearing cases, written out (the rest follow the same shape):

  ```ts
  test('a blur and a return write one row, on the RETURN, with the span it lasted', async () => {
    // The mirror of the one-row-per-completed-pause law. Fails if a row is
    // written on blur, or if the duration comes from anywhere but the span.
    const h = harness();
    h.watcher.windowBlurred();
    expect(h.events, 'nothing while the absence is still in progress').toEqual([]);

    h.advance(37_000);
    await h.watcher.windowFocused();
    expect(h.events).toEqual(['write:app_switch:sess-1:37', 'push:app_switch']);
  });

  test('a switch-away shorter than the floor is not an interruption', async () => {
    // Spec §7 risk 2, and DELIBERATELY not decision E1's `N`. Fails if the
    // debounce is dropped: a Win+Tab flick would land a row, and the escape
    // data E1 has to be chosen from would be mostly noise.
    const h = harness();
    h.watcher.windowBlurred();
    h.advance(MIN_AWAY_MS - 1);
    await h.watcher.windowFocused();
    expect(h.events).toEqual([]);
  });

  test('locking the screen writes ONE row, not one per signal', async () => {
    // Windows blurs the window when it locks, so the naive shape writes an
    // app_switch AND a device_locked for a single walk away — inflating a log
    // Phase 5 will weight. Fails if the lock does not take over the absence
    // the blur opened.
    const h = harness();
    h.watcher.windowBlurred();
    h.advance(500);
    h.watcher.screenLocked();
    h.advance(30_000);
    // The focus that comes back with the unlock must NOT close it early…
    await h.watcher.windowFocused();
    expect(h.events, 'the unlock owns this absence').toEqual([]);
    await h.watcher.screenUnlocked();
    // …and the duration runs from the BLUR, which is when the user actually left.
    expect(h.events).toEqual(['write:device_locked:sess-1:30', 'push:device_locked']);
  });

  test('a session that ends while the user is away still gets its row (E4)', async () => {
    // "If the session ends first, the row is written at end with the duration
    // up to that point." Fails if the reconcile drops the open absence: the
    // escape that ended the session would be the one escape never recorded.
    const h = harness();
    h.watcher.windowBlurred();
    h.advance(12_000);
    h.setSession(null);
    await h.watcher.sync(null);
    expect(h.events).toEqual(['write:app_switch:sess-1:12', 'push:app_switch']);
  });

  test('a session that PAUSES while away writes nothing', async () => {
    // The pause row already accounts for that span. Fails if the discard
    // becomes a flush — one absence counted twice, under two kinds, in an
    // append-only log where it can never be corrected.
    const h = harness();
    h.watcher.windowBlurred();
    h.advance(12_000);
    const paused = snap({ pauseStartedAtMs: T0 + 1_000 });
    h.setSession(paused);
    await h.watcher.sync(paused);
    expect(h.events).toEqual([]);
  });

  test('an absurdly long absence is capped, not dropped', async () => {
    // rules.ts refuses anything past a day, and this write is fire-and-forget:
    // a rejected insert is a silently lost row. Fails if the raw span is passed
    // through — assertDurationS would throw and nothing would be recorded.
    const h = harness();
    h.watcher.windowBlurred();
    h.advance(30 * 60 * 60 * 1000);
    await h.watcher.windowFocused();
    expect(h.events).toEqual(['write:app_switch:sess-1:86400', 'push:app_switch']);
  });

  test('a failed write rings no doorbell and does not wedge the watcher', async () => {
    // Fails if `away` is cleared after the await: one rejected insert would
    // leave the watcher permanently "away" and every later escape unlogged.
    const h = harness();
    h.failWrites();
    h.watcher.windowBlurred();
    h.advance(5_000);
    await expect(h.watcher.windowFocused()).rejects.toThrow('disk full');
    expect(h.events, 'no doorbell for a row that does not exist').toEqual([]);

    // And the next absence is recorded normally.
    h.watcher.windowBlurred();
    h.advance(5_000);
    await expect(h.watcher.windowFocused()).rejects.toThrow('disk full');
  });

  test('the kinds this module can write are inside core\'s closed vocabulary', () => {
    // rules.ts names this module's job as the realistic accident: "Phase 3's
    // window watcher writing kind: app_switch_${slug(appName)}". The union
    // type stops it at compile time; this stops a union member that core has
    // never heard of.
    for (const kind of ESCAPE_KINDS) expect(KINDS.has(kind)).toBe(true);
    expect([...ESCAPE_KINDS]).toEqual(['app_switch', 'device_locked']);
  });

  test('the module keeps no state outside itself: no fs, no electron, no core runtime', () => {
    // Same guard as focused-mode.test.ts, for the same reason: absence state is
    // in memory, and an import is how that quietly stops being true.
    const source = readFileSync(
      fileURLToPath(new URL('../src/main/escape-log.ts', import.meta.url)),
      'utf8',
    );
    const imports = [...source.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
    expect(imports.filter((s) => s?.startsWith('node:'))).toEqual([]);
    expect(imports.filter((s) => s === 'electron')).toEqual([]);
    const coreRuntime = [...source.matchAll(/^import\s+(?!type)[^;]*from\s+['"]@nerdyapp\/core/gm)];
    expect(coreRuntime).toEqual([]);
  });
  ```

- [ ] Implement `app/src/main/escape-log.ts`:

  ```ts
  import type { ActiveSessionSnapshot } from '@nerdyapp/core';

  /**
   * The kinds this module may write — a UNION, not a string.
   *
   * `rules.ts` predicts this exact module: "the realistic accident is not
   * malice, it is Phase 3's window watcher writing
   * `kind: app_switch_${slug(appName)}`". A union makes that a compile error
   * rather than a code review someone has to remember to do, and the closed set
   * in core still refuses it twice more — at the push and at the write.
   *
   * The log records the KIND of event and never which application was involved
   * (data-model.md §3.6). This module never learns which application it was:
   * `blur` carries no identity, and nothing here asks the OS for one.
   */
  export type EscapeKind = 'app_switch' | 'device_locked';

  /** Runtime mirror of the union, so a test can hold it against core's KINDS. */
  export const ESCAPE_KINDS: readonly EscapeKind[] = ['app_switch', 'device_locked'];

  /**
   * Below this, a switch-away is not an interruption (spec §7 risk 2).
   *
   * Win+Tab flicker, a screenshot tool taking focus for a frame, a notification
   * toast: these blur the window without the user having gone anywhere. The
   * floor is PROVISIONAL and is deliberately NOT decision E1's `N` — E1 is the
   * idle threshold, it is a different number, and it is chosen from the data
   * this module produces. Do not conflate them.
   */
  export const MIN_AWAY_MS = 1_000;

  /**
   * `rules.ts` refuses a duration past a day, and every write here is
   * fire-and-forget from an event handler, so a refusal is a silently lost row.
   * A capped row still says an absence happened; no row says nothing did.
   */
  const MAX_AWAY_S = 86_400;

  export interface EscapeDeps {
    snapshot: () => ActiveSessionSnapshot | null;
    logEscape: (a: {
      sessionId: string;
      kind: EscapeKind;
      occurredAt: Date;
      durationS: number;
    }) => Promise<void>;
    /** Rings the renderer's doorbell — pushSessionEvent(wc, kind) in production. */
    push: (kind: EscapeKind) => void;
    now: () => Date;
  }

  interface Absence {
    readonly sessionId: string;
    readonly kind: EscapeKind;
    readonly since: Date;
  }

  /**
   * The escape log (P32B, spec §3 items 1–2, decision E4).
   *
   * ## The law
   *
   * ONE ROW PER COMPLETED ABSENCE, written on the RETURN — the same law the
   * pause log obeys, and for the same reason: an append-only log is what the
   * union-dedup sync strategy relies on (V3 spec §4.4), so nothing is written
   * until its duration is known, and nothing is ever updated afterwards. The
   * corollary is that an absence which never completes writes NOTHING, exactly
   * as the pause a crash died inside wrote nothing (verified at the keyboard,
   * P31D).
   *
   * An absence starts only when a FOCUSED session is live and RUNNING: plain
   * sessions are untouched (E3), and a paused user is expected to leave (E4).
   *
   * ## Why there is one absence and not two
   *
   * Windows blurs the window when it locks the screen. Tracking `app_switch`
   * and `device_locked` independently therefore writes two rows for one walk
   * away. So there is a single absence, and a lock TAKES OVER the one a blur
   * opened — keeping the original `since`, because the user left when they
   * left, not when the lock screen appeared. Symmetrically, the focus that
   * arrives with an unlock does not close a `device_locked` absence: Windows
   * does not promise which of `focus` and `unlock-screen` lands first, so each
   * kind is closed only by its own signal.
   *
   * ## Fail open
   *
   * Nothing here can block anything. Absence state is the one field below,
   * never persisted, so process death releases it. Every write is awaited by a
   * caller that voids and logs the rejection, so a full disk costs a row we
   * regret rather than a user who is stuck (focus-enforcement §2.1/§2.3).
   */
  export class EscapeWatcher {
    private away: Absence | null = null;

    constructor(private readonly deps: EscapeDeps) {}

    windowBlurred(): void {
      this.begin('app_switch');
    }

    screenLocked(): void {
      const away = this.away;
      if (away === null) {
        this.begin('device_locked');
        return;
      }
      // Take over the absence the accompanying blur opened, keeping its start.
      if (away.kind === 'app_switch') this.away = { ...away, kind: 'device_locked' };
    }

    windowFocused(): Promise<void> {
      if (this.away?.kind !== 'app_switch') return Promise.resolve();
      return this.close();
    }

    screenUnlocked(): Promise<void> {
      if (this.away?.kind !== 'device_locked') return Promise.resolve();
      return this.close();
    }

    /**
     * Reconcile after every session mutation settles — the same declarative
     * seam `FocusedModeController` uses, and for the same reason: the
     * twice-hardened `SessionController` gets no new lifecycle callbacks.
     *
     * Whatever interleaving the controller resolved to, the absence matches it
     * afterwards.
     */
    async sync(snapshot: ActiveSessionSnapshot | null): Promise<void> {
      const away = this.away;
      if (away === null) return;

      const same = snapshot !== null && snapshot.id === away.sessionId;
      if (same && snapshot.pauseStartedAtMs === null) return; // nothing changed for us

      this.away = null;
      // Paused while away: DISCARDED, not flushed. The pause row already
      // accounts for that span, and one absence must never be counted twice
      // under two kinds in a log that can never be corrected.
      if (same) return;
      // The session ended (or a different one is live). E4: the row is written
      // with the duration up to that point.
      await this.write(away, this.deps.now());
    }

    private begin(kind: EscapeKind): void {
      // Idempotent: a burst of blurs must not restart the clock, or the
      // recorded absence would be measured from the last of them.
      if (this.away !== null) return;
      const s = this.deps.snapshot();
      if (s === null || s.mode !== 'focused' || s.pauseStartedAtMs !== null) return;
      this.away = { sessionId: s.id, kind, since: this.deps.now() };
    }

    private async close(): Promise<void> {
      const away = this.away;
      if (away === null) return;
      // CLEARED BEFORE THE AWAIT, never after — the rule SessionController
      // exists to state. A rejected write must not leave the watcher stuck
      // away forever, and a second return arriving mid-write must not write
      // the same absence twice.
      this.away = null;
      await this.write(away, this.deps.now());
    }

    private async write(away: Absence, until: Date): Promise<void> {
      const ms = until.getTime() - away.since.getTime();
      if (ms < MIN_AWAY_MS) return;
      await this.deps.logEscape({
        sessionId: away.sessionId,
        kind: away.kind,
        occurredAt: away.since,
        // Clamped at both ends. Below: the wall clock is not monotonic, so an
        // NTP correction mid-absence would otherwise store a negative — the
        // same reason `pauseSpanSeconds` clamps. Above: see MAX_AWAY_S.
        durationS: Math.min(MAX_AWAY_S, Math.max(0, Math.trunc(ms / 1000))),
      });
      // AFTER the write, never before: the doorbell tells the renderer to
      // re-read, and a renderer that re-read first would cache a detail
      // without the row it was told about — freshness inverted.
      this.deps.push(away.kind);
    }
  }
  ```

- [ ] **Probe red (three, each read for *why* it failed):**
  1. Move `this.deps.push(...)` above the `await this.deps.logEscape(...)` → test 15 fails on the
     ordering assertion (`['push:…','write:…']`).
  2. Delete the `s.pauseStartedAtMs !== null` clause from `begin` → test 4 fails.
  3. Replace `Math.min(MAX_AWAY_S, …)` with the raw value → test 17 fails on the duration, **not**
     on a type error.

  For each: confirm the reported failure is an `expect` mismatch. A `tsc`/vitest transform error
  means the probe never reached the code and proves nothing.
- [ ] Commit: `feat(app): the escape log - one row per completed absence, written on return`.

### Task 2: wire it into main — real events, real writes, real doorbell

Nothing in `main/index.ts` is unit-testable (it imports Electron), so this task's correctness is
carried by Task 1's unit tests plus the smoke in Task 5. Say that out loud rather than pretending
otherwise.

- [ ] Import `powerMonitor` alongside the existing Electron imports, and build the watcher
  immediately after the `ExitController` block:

  ```ts
  /*
   * The escape log (P32B). The gates and the law live in EscapeWatcher; this is
   * only the plumbing — which OS signals mean what, and how a write reaches the
   * database and the renderer.
   *
   * `push` guards on isDestroyed: `webContents.send` on a destroyed window
   * THROWS, and an absence can still be in flight when completeExit destroys
   * the window out from under it. A rejected fire-and-forget promise inside a
   * `blur` handler is an unhandled rejection, which Node takes the process down
   * for — the app would die on the way out and look like a crash.
   */
  const escapes = new EscapeWatcher({
    snapshot: () => controller.snapshot(),
    logEscape: (a) =>
      opened.repositories.interruptions.logSessionEvent({
        sessionId: a.sessionId,
        kind: a.kind,
        occurredAt: a.occurredAt,
        durationS: a.durationS,
        // Explicit rather than left to the column default: production code, not
        // the schema, decides this. focus-enforcement §7 records both kinds as
        // blocked = false — Tier 1 detects escapes, it never blocks them.
        blocked: false,
      }),
    push: (kind) => {
      if (!win.isDestroyed()) pushSessionEvent(win.webContents, kind);
    },
    now: () => new Date(),
  });

  /** One place to swallow a rejected escape write, loudly. */
  const escapeFailed = (why: string) => (error: unknown) => {
    console.error(`[nerdyapp] escape log (${why}) failed: ${String(error)}`);
  };

  win.on('blur', () => {
    escapes.windowBlurred();
  });
  win.on('focus', () => {
    void escapes.windowFocused().catch(escapeFailed('return'));
  });
  powerMonitor.on('lock-screen', () => {
    escapes.screenLocked();
  });
  powerMonitor.on('unlock-screen', () => {
    void escapes.screenUnlocked().catch(escapeFailed('unlock'));
  });
  ```

- [ ] Reconcile the watcher from the same seam the window-state machine uses. `registerIpc` is
  called **before** the window exists, so the watcher goes in a late-bound holder exactly as
  `focused` and `exiting` already do — declare `const escaping: { watcher?: EscapeWatcher } = {}`
  beside them, assign `escaping.watcher = escapes` where the watcher is built, and widen the
  existing callback:

  ```ts
  afterSessionMutation: () => {
    const snap = controller.snapshot();
    focused.mode?.sync(snap);
    // Fire-and-forget: reconciliation must not make a session mutation wait on
    // a disk write, and E4's flush is the only thing it can produce.
    void escaping.watcher?.sync(snap).catch(escapeFailed('session change'));
  },
  ```

  (`escapeFailed` must therefore be declared at the same scope as the holders — move it above
  `registerIpc`, not into the window block.)
- [ ] **Deliberately NOT done:** no flush at `will-quit`. An absence open when the process dies
  writes nothing, which is the same answer the pause log gives — the P31D crash record confirmed
  at the keyboard that a pause which never completed leaves no row. Consistency here is the
  feature; a best-effort write during shutdown is a race that would sometimes produce a row and
  sometimes not.
- [ ] Commit: `feat(app): main watches for escapes and rings the doorbell after it writes`.

### Task 3: push-driven freshness — decision C1's promise, cashed a second time

- [ ] Write the failing tests first, in `ui/test/data/store.test.ts`, beside the mutation map they
  belong with:

  ```ts
  test('the doorbell invalidates the LIVE session detail, and only that one', async () => {
    /*
     * THE PUSH ROW OF THE INVALIDATION MAP. Main is the only writer the renderer
     * cannot see coming, and what a main-process write makes stale is exactly
     * one thing: the event log of the session it was written for.
     *
     * Counted the same way every other row is — by the reads the gateway
     * actually received. Fails three ways: if the row is dropped (no reload, so
     * the escape never appears); if it invalidates every cached detail (an
     * unrelated session re-reads for nothing); and if it invalidates history or
     * the active session, neither of which a log row changes.
     */
    const id = await aSubject();
    // An older, ended session whose detail the user has expanded in Stats.
    await store.startSession(id);
    await store.endSession();
    const older = fake.repos.store.sessions[0]!.id;
    await store.sessionDetail(older).ensure();
    // ...and the live one main is writing to.
    await store.startSession(id, 'focused');
    const live = fake.repos.store.sessions[1]!.id;
    await store.sessionDetail(live).ensure();
    await warmed();

    fake.emitSessionEvent('app_switch');
    await flush();

    expect(reloads(fake.calls)).toEqual([`loadSessionDetail:${live}`]);
  });

  test('device_locked invalidates the same row; exit_attempt invalidates nothing', async () => {
    /*
     * The asymmetry is the point, and it is why the map is data rather than an
     * `if`. `app_switch` and `device_locked` ring AFTER their row exists.
     * `exit_attempt` rings when main has INTERCEPTED a close — before any row
     * is written and possibly before any row ever is (the user may stay).
     * Re-reading on it would read ahead of the write.
     *
     * Fails if someone invalidates on every kind, which reads as harmless and
     * teaches the map that the doorbell means "a row landed" when for this kind
     * it means "answer me".
     */
    const id = await aSubject();
    await store.startSession(id, 'focused');
    const live = fake.repos.store.sessions[0]!.id;
    await store.sessionDetail(live).ensure();
    await warmed();

    fake.emitSessionEvent('exit_attempt');
    await flush();
    expect(reloads(fake.calls)).toEqual([]);

    fake.emitSessionEvent('device_locked');
    await flush();
    expect(reloads(fake.calls)).toEqual([`loadSessionDetail:${live}`]);
  });

  test('the doorbell does not CREATE a detail the user never opened', async () => {
    // `sessionDetail(id)` is a factory: calling it to invalidate would populate
    // a cache the map deliberately holds only expanded rows in — a privacy
    // posture as much as a memory one. Fails if the handler reaches for
    // `sessionDetail(...)` instead of the cache.
    const id = await aSubject();
    await store.startSession(id, 'focused');
    const live = fake.repos.store.sessions[0]!.id;
    await warmed();

    fake.emitSessionEvent('app_switch');
    await flush();
    expect(reloads(fake.calls)).toEqual([]);

    // And the resource is still cold: its first ensure() is its FIRST read.
    await store.sessionDetail(live).ensure();
    expect(fake.calls.filter((c) => c === `loadSessionDetail:${live}`)).toHaveLength(1);
  });

  test('the doorbell still reaches the subscriber it wraps', async () => {
    // The store now sits between the gateway and AppShell's handler. Fails if
    // the invalidation wrapper swallows the callback — the exit prompt would
    // stop appearing, and the window would block closes with nothing on screen
    // to answer, which is the P32A trap all over again.
    const seen: string[] = [];
    const off = store.onSessionEvent((e) => seen.push(e.kind));
    fake.emitSessionEvent('exit_attempt');
    expect(seen).toEqual(['exit_attempt']);
    off();
    fake.emitSessionEvent('exit_attempt');
    expect(seen, 'unsubscribe still unsubscribes').toEqual(['exit_attempt']);
  });
  ```

  > **Note for the implementer:** `startSession(id, 'focused')` needs `Store.startSession`'s
  > existing `mode` parameter — no change. If `warmed()` does not currently clear
  > `loadSessionDetail` calls, it does not need to: it clears `fake.calls` wholesale.

- [ ] Implement in `ui/src/data/store.ts`. Above `createStore`:

  ```ts
  /**
   * THE PUSH ROW OF THE INVALIDATION MAP (decision C1, cashed a second time).
   *
   * P32A opened the doorbell with one consumer — a close to answer. P32B is the
   * producer C1 was deferred for: main writes escape rows the renderer never
   * asked for, and this is the one call site that turns them into freshness.
   *
   * Keyed by kind and DATA, like the mutation map below, so it is tested the
   * same way — by counting the reads the gateway actually receives.
   *
   * `exit_attempt` is deliberately absent. That doorbell rings when main has
   * intercepted a close, BEFORE any row exists and possibly before any row ever
   * does. Re-reading on it would read ahead of the write.
   */
  const PUSH_REFRESHES_LIVE_DETAIL: ReadonlySet<string> = new Set(['app_switch', 'device_locked']);
  ```

  Inside `createStore`, beside the `details` map:

  ```ts
  /**
   * Invalidates the live session's detail IF the renderer is holding one.
   *
   * `sessionDetail()` would CREATE the resource, which is wrong twice over: the
   * map deliberately holds only rows the user expanded, and inventing one here
   * would invalidate something nothing is showing. Only a cached detail can be
   * stale.
   *
   * The push carries `{ kind }` and nothing else — no session id, by design —
   * so the id comes from the renderer's own view of what is live. With nothing
   * loaded there is nothing to name, and nothing is invalidated.
   */
  function refreshLiveDetail(): void {
    const state = activeSession.state.value;
    const id = state.status === 'ready' ? (state.value?.id ?? null) : null;
    if (id === null) return;
    details.get(id)?.invalidate();
  }
  ```

  and replace the `onSessionEvent` passthrough:

  ```ts
  onSessionEvent: (cb) =>
    gateway.onSessionEvent?.((e) => {
      if (PUSH_REFRESHES_LIVE_DETAIL.has(e.kind)) refreshLiveDetail();
      cb(e);
    }) ?? (() => undefined),
  ```

  Update the P32A comment block on the `Store` interface — it currently says "P32B's push
  freshness is the doorbell's job, not these mutations'". That is still true; make it read as a
  statement of where the row now lives rather than a forward reference.
- [ ] **Probe red (two):** delete `'app_switch'` from the set → test 1 fails on an empty reload
  list. Replace `details.get(id)?.invalidate()` with `sessionDetail(id).invalidate()` → the
  "does not CREATE" test fails. Read both failures; neither may be a type error.
- [ ] Commit: `feat(ui): the doorbell invalidates the live session's log, and only that`.

### Task 4: the return prompt — dismissal must never cost more than the escape did

- [ ] `ui/src/session/ReturnPrompt.vue`, modelled on `ExitPrompt` (it owns no store; it emits and
  the shell acts, and it owns its own clock so the elapsed figure cannot freeze — the E2 defect
  P32A's review found):

  ```vue
  <script setup lang="ts">
  import { computed, onMounted, onUnmounted, ref } from 'vue';

  import type { ActiveSessionSnapshot } from '@nerdyapp/core';
  import { ActiveSession } from '@nerdyapp/core/domain';

  import ModalFrame from '../dialogs/ModalFrame.vue';
  import { hhmmss } from '../data/format.js';

  /**
   * The welcome-back dialog (P32B, spec §3 item 1).
   *
   * It reports a row that has ALREADY been written — the switch-away was logged
   * on return, in main, before this doorbell rang. So it has exactly one job
   * and one control: acknowledge and get out of the way.
   *
   * THE BUDGET: dismissal costs ONE interaction, and Escape does it too. A
   * prompt about an interruption that is itself an interruption is worse than
   * no prompt; it must never cost more than the escape did.
   *
   * Elapsed time, not a countdown (E2), and derived on a ticker from the
   * session's own timestamps rather than handed in once — a frozen elapsed is
   * an invented number, which is the thing E2 refused.
   */
  const props = defineProps<{ snapshot: ActiveSessionSnapshot }>();
  const emit = defineEmits<{ dismiss: [] }>();

  const now = ref(Date.now());
  let ticker: ReturnType<typeof setInterval> | undefined;
  onMounted(() => {
    ticker = setInterval(() => {
      now.value = Date.now();
    }, 500);
  });
  onUnmounted(() => {
    if (ticker !== undefined) clearInterval(ticker);
  });

  const elapsedLine = computed(() =>
    hhmmss(ActiveSession.restore(props.snapshot).elapsedMs(new Date(now.value))),
  );
  </script>

  <template>
    <div data-testid="return-prompt">
      <ModalFrame
        kicker="WELCOME BACK"
        title="You stepped away"
        :hint="`${elapsedLine} in. Still going?`"
        @dismiss="emit('dismiss')"
      >
        <p class="body-line">
          That switch is in your log — kind and duration, nothing about where you went. Picking the
          thread back up now is the whole trick.
        </p>

        <template #actions>
          <span class="foot-note">Esc does the same thing.</span>
          <button
            type="button"
            class="na-btn na-btn--primary"
            data-testid="return-dismiss"
            @click="emit('dismiss')"
          >
            Still going
          </button>
        </template>
      </ModalFrame>
    </div>
  </template>

  <style scoped>
  .body-line {
    margin: 0 0 6px;
    font-size: 12.5px;
    color: var(--na-faint-strong);
  }

  .foot-note {
    flex: 1;
    font-size: 11.5px;
    color: var(--na-faint-soft);
  }
  </style>
  ```

- [ ] `ui/test/session/return-prompt.test.ts`, same scaffolding as `exit-prompt.test.ts` (fake
  timers, `attachTo: document.body`, unmount rather than wiping the body):

  | Test | Fails if… |
  |---|---|
  | it shows elapsed time and never a countdown | the copy claims a number schema v1 cannot know (E2) |
  | the elapsed figure ticks while the prompt sits open | the number is captured once — the exact defect P32A's review found in `ExitPrompt` |
  | the clock excludes paused time | the prompt does its own wall-clock arithmetic instead of `ActiveSession`'s |
  | clicking Still going emits `dismiss` once | the one control is unwired |
  | Escape emits `dismiss` | `ModalFrame`'s dismissible default regresses (it was silently `false` for the whole of P31C) |
  | there is exactly ONE action control in the footer | a second choice is added, doubling the cost of an acknowledgement |

  The last one, written out, because it is the budget stated structurally:

  ```ts
  test('there is exactly one way out, and it is one interaction', async () => {
    // The prompt reports a row that is already written; there is nothing to
    // decide. Fails if a second button appears — an interruption prompt that
    // costs two interactions is worse than no prompt at all.
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const wrapper = open();
    expect(wrapper.findAll('button')).toHaveLength(1);
    await user.click(wrapper.find('[data-testid="return-dismiss"]').element);
    expect(wrapper.emitted('dismiss')).toHaveLength(1);
  });
  ```

- [ ] `ui/src/shell/AppShell.vue`:

  ```ts
  /** A switch-away was logged and the user is back. Acknowledge-only. */
  const pendingReturn = ref(false);
  ```

  extend the doorbell handler (unchanged in shape — still one call site):

  ```ts
  unsubscribe = store.onSessionEvent((e) => {
    if (e.kind === 'exit_attempt') pendingExit.value = true;
    // F2: the prompt greets a switch-away, not an unlock — returning from a
    // locked screen is already a deliberate act. The row is written either way.
    if (e.kind === 'app_switch') pendingReturn.value = true;
  });
  ```

  extend the existing session watch (the rule a prompt cannot outlive its session):

  ```ts
  watch(liveSnapshot, (snapshot) => {
    if (snapshot === null) {
      pendingExit.value = false;
      pendingReturn.value = false;
    }
  });
  ```

  and render it, suppressed behind anything that demands a decision:

  ```html
  <!--
    Last in the dialog list and suppressed while anything else is up. The exit
    prompt and the survey are DECISIONS; this is an acknowledgement, and two
    dialogs at z-index 200 would let the user answer the wrong one. Reachable:
    the exit prompt is on screen, the user alt-tabs away and comes back.
  -->
  <ReturnPrompt
    v-if="pendingReturn && !pendingExit && surveyFor === null && liveSnapshot !== null"
    :snapshot="liveSnapshot"
    @dismiss="pendingReturn = false"
  />
  ```

- [ ] `ui/test/session/return-flow.test.ts` (fake-gateway emitter, `InteractionCounter`, the same
  `withFocusedSession` setup `exit-flow.test.ts` uses):

  | Test | Fails if… |
  |---|---|
  | the `app_switch` doorbell raises the prompt | the shell ignores the kind the whole slice produces |
  | `device_locked` and `exit_attempt` do **not** raise it | the shell reacts to any pushed kind — the P32A test already guards the mirror of this, and a third kind is now live on the same channel |
  | dismissal costs exactly **one** interaction and writes nothing | a confirmation is added, or the prompt starts calling a gateway method (it has nothing to write — the row already exists) |
  | it does not appear over the exit prompt | the suppression is dropped and two dialogs stack, letting the user answer the wrong one |
  | it clears when the session ends by any route | a prompt outlives the session it is about — the exact P32A defect, in a new component |

  ```ts
  test('the prompt never covers a decision the user still owes', async () => {
    // Reachable: the exit prompt is up, the user alt-tabs away, comes back.
    // Fails if the suppression is dropped — the acknowledgement would land on
    // top of the question about closing the window.
    const m = mountWithStore(AppShell);
    await withFocusedSession(m);

    m.fake.emitSessionEvent('exit_attempt');
    await settle(m.wrapper);
    m.fake.emitSessionEvent('app_switch');
    await settle(m.wrapper);

    expect(m.wrapper.find('[data-testid="exit-prompt"]').exists()).toBe(true);
    expect(m.wrapper.find('[data-testid="return-prompt"]').exists()).toBe(false);

    // …and it is not lost: answering the exit prompt lets it through.
    await userEvent.setup().click(el(m, 'exit-stay'));
    await settle(m.wrapper);
    expect(m.wrapper.find('[data-testid="return-prompt"]').exists()).toBe(true);
  });
  ```

- [ ] **Probe red (two):** remove `&& !pendingExit` from the `v-if` → the suppression test fails.
  Change the handler to `if (e.kind !== 'exit_attempt') pendingReturn.value = true;` → the
  `device_locked` test fails. Read both failures.
- [ ] Commit: `feat(ui): the return prompt - one interaction, and it never outranks a decision`.

### Task 5: the smoke — the escape rows proved in the built product

The unit tests prove the law; only the smoke proves the wiring — that a real `blur` reaches a real
repository and comes back out of a real Stats detail.

**Honest limitation, to be written into the smoke's comment and the handoff:** the smoke window is
created with `show: false`, so it never holds real OS focus and cannot receive a genuine
`blur`/`focus` pair. The smoke therefore **emits the events synthetically**
(`win.emit('blur')`, `powerMonitor.emit('lock-screen')`) — `BrowserWindow` and `powerMonitor` are
`EventEmitter`s, so this drives the real listeners, the real watcher, the real write and the real
render. What it does **not** prove is that Windows delivers those events at all. That stays on the
manual list, alongside the visual walkthrough.

- [ ] Insert after the self-report check (step 6) and before exit friction (step 6b):

  ```ts
  /*
   * 6a. THE ESCAPE LOG. Synthetic events, real everything else — see the note
   * in the plan: a hidden window never holds OS focus, so a genuine blur is not
   * available headlessly. Emitting drives the identical listeners.
   */
  win.emit('blur');
  await wait(1300); // over MIN_AWAY_MS, so this is an interruption and not flicker
  win.emit('focus');
  const backUp = await waitFor('return-prompt');
  check('coming back from a switch-away raises the return prompt', backUp, String(backUp));
  await click('return-dismiss');
  check(
    'the return prompt is dismissed in one interaction',
    (await js('document.querySelector(\'[data-testid="return-prompt"]\') === null')) as boolean,
    await text(),
  );

  // A flick, under the floor: this must leave NO row (spec §7 risk 2).
  win.emit('blur');
  await wait(120);
  win.emit('focus');
  await settle();

  // The lock/unlock pair, the second kind. No prompt for this one (F2).
  powerMonitor.emit('lock-screen');
  await wait(1300);
  powerMonitor.emit('unlock-screen');
  await settle();
  ```

- [ ] Extend the Stats-detail assertions at step 8 (they already read the real database back
  through a fresh query — that is what proves the write crossed IPC):

  ```ts
  check('the switch-away was logged', detail.includes('Switched away'), detail);
  check('the screen lock was logged', detail.includes('Screen locked'), detail);
  // The debounce, in the artefact: two blur/focus pairs happened, one of them
  // under the floor. Two rows here would mean the floor is not applied where it
  // matters, and the E1 dataset would be mostly flicker.
  check(
    'the sub-second flick was NOT logged',
    (detail.match(/Switched away/g) ?? []).length === 1,
    detail,
  );
  ```

  `powerMonitor` must be added to the Electron import list in `index.ts` (it is needed by Task 2
  anyway).
- [ ] **Probe the smoke red (two):** (a) no-op `logEscape`'s call to `logSessionEvent` → both
  label checks fail; (b) set `MIN_AWAY_MS = 0` → the flick check fails with `2`. Rebuild between
  probe and restore (`npm run smoke` runs `electron-vite build` first — `smoke:product` does not,
  and running that after an edit is how a probe silently tests the old bundle).
- [ ] Record the new check count (27 → expected 32; **report the real number**).
- [ ] Commit: `test(app): the smoke drives real escapes through the built product`.

### Task 6: verification, PR, and the independent review

- [ ] All eight gates, exit codes captured, output seen, nothing piped through a filter to decide
  pass/fail. From `desktop/`: `npm test` · `npm run typecheck` · `npm run lint` ·
  `npm run verify:sqlite`. From `desktop/packages/app/`: `npm run smoke` · `npm run smoke:test` ·
  `npm run verify:crash` · `npm run verify:builds`.
- [ ] `verify:crash` deserves a look rather than a tick: the crash harness drives a **focused**
  session and kills it. The watcher must not change what recovery makes of that session, and the
  fail-open assertion at relaunch must still hold. If the arm phase's synthetic-free run happens
  to produce a real blur, an extra `app_switch` row may appear — recovery ignores the event log
  entirely, so the assertions should be unaffected. Confirm rather than assume.
- [ ] PR into `main` with: the probe table (probe → expected failure → observed failure line), the
  new smoke check count, and an explicit statement that `CHANNELS` is still 17 and `EVENTS` still 1.
- [ ] **Dispatch the independent review — target: the absence state machine and its wiring.** Brief:
  > `escape-log.ts` and its wiring in `main/index.ts`. Find a sequence of blurs, locks, unlocks,
  > pauses, session ends and window destruction that writes a row against the wrong session, writes
  > two rows for one absence, writes none for a real one, or leaves the watcher wedged. The
  > adjacent question: can any path put an application's identity into a row or a push? `rules.ts`
  > names this module as the accident it was written to prevent. Probing red proves the failures I
  > thought of; you are being asked about the one I did not.
- [ ] Apply findings, re-probe, squash-merge, update both handoffs.

## Verification commands

```bash
cd desktop && npm test > test.log 2>&1; echo "test=$?"
npm run typecheck > tc.log 2>&1; echo "tc=$?"; npm run lint > lint.log 2>&1; echo "lint=$?"
npm run verify:sqlite > sqlite.log 2>&1; echo "sqlite=$?"
cd packages/app && npm run smoke > smoke.log 2>&1; echo "smoke=$?"
npm run smoke:test > smoket.log 2>&1; echo "smoket=$?"
npm run verify:crash > crash.log 2>&1; echo "crash=$?"
npm run verify:builds > builds.log 2>&1; echo "builds=$?"
```

## What P32B deliberately does NOT do

- **No `idle_timeout`** — P32C, gated on E1, and `N` comes from the data these rows produce.
- **No window enumeration, no titles, no process names.** The privacy line is structural here:
  `blur` carries no identity and nothing in this slice asks for one.
- **No blocking of app switching** — Tier 1 detects and logs; it never prevents (masterplan
  decision 6, focus-enforcement §3).
- **No new IPC channel and no second push event.** If either becomes necessary, the design is
  wrong.
- **No plain-mode escape rows** (pending F1) and **no `notification` rows** (E6 — the kind stays
  in the vocabulary, unwritten, because the app suppresses nothing and R1 proved it cannot).
