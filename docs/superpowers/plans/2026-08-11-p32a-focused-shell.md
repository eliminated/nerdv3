# P32A — the focused shell: Implementation Plan

> **For agentic workers:** hybrid mode (Isaac's standing choice): inline execution, with **one
> dedicated independent review target — the fail-open path (Task 2)** — dispatched before the PR
> merges. Steps use checkbox syntax for tracking. Spec:
> [`../specs/2026-08-11-p32-focused-mode-design.md`](../specs/2026-08-11-p32-focused-mode-design.md);
> decisions E1–E6 are settled there and are not re-litigated here.

**Goal:** choosing Focus makes the window a restriction the app honours and accounts for:
fullscreen + always-on-top + display-awake while the focused session lives, exit friction whose
refusal and acceptance are both logged, the C1 push channel opened as a doorbell, and the honest
DND card replacing every scrap of copy R1 killed. All of it failing open.

**Branch:** `feat/p32a-focused-shell`, PR into `main`, squash merge.

## Global constraints

- **Zero schema changes; zero core rule changes.** The vocabulary already holds `exit_attempt`;
  `logSessionEvent` already takes `blocked`. `detail` stays written by nothing.
- **`SessionController` is NOT touched.** It is the twice-review-hardened piece; the window
  state machine observes it from the IPC boundary instead (Task 2's design note).
- **The push payload is `{ kind }` and nothing else** — constructed by a helper that cannot
  express more, tested as such.
- **Every renderer-triggerable main action validates its own preconditions in main** — a
  spurious `resolveExitAttempt` with no prompt pending writes NOTHING (a compromised renderer
  must not be able to fabricate `exit_attempt` rows).
- **The deep-link URI is hard-coded in main.** The channel takes no argument; a
  renderer-supplied URL into `shell.openExternal` is the P31B navigation exploit wearing a hat.
- Every test names the change that would make it fail; every guard is seen red; exit codes
  captured, never piped through a filter. Verification from `desktop/`:
  `npm test` · `npm run typecheck` · `npm run lint` · `npm run verify:sqlite` · both smokes ·
  `npm run verify:crash` · `cd packages/app && npm run verify:builds`.

## File structure

**Created**

| File | Responsibility |
|---|---|
| `app/src/main/focused-mode.ts` | `FocusedModeController` + the `FocusWindow` interface |
| `app/test/focused-mode.test.ts` | the transition table + fail-open invariants |
| `ui/src/session/ExitPrompt.vue` | the friction dialog |
| `ui/test/session/exit-prompt.test.ts` | its own rules |
| `ui/test/session/exit-flow.test.ts` | the shell-level flow, budget included |

**Modified**

| File | Change |
|---|---|
| `app/src/shared/ipc.ts` | `CHANNELS` 14 → 17 (`completeExit`, `openDndSettings`, `resolveExitAttempt`); new `EVENTS = ['sessionEvent']` + `eventName()` |
| `app/src/main/ipc.ts` | the three handlers, injected with the focused-mode hooks |
| `app/src/main/index.ts` | real `FocusWindow`, `sync()` at the invoke boundary, close interception, smoke + crash-harness extensions |
| `app/src/preload/api.ts` | `createApi(invoke, subscribe)`; `onSessionEvent` |
| `app/src/preload/index.ts` | pass the `ipcRenderer.on`-backed subscribe |
| `app/test/ipc-surface.test.ts` | pins CHANNELS *and* EVENTS, all three places |
| `ui/src/data/gateway.ts` | optional `onSessionEvent` on `Gateway` |
| `ui/test/support/fake-gateway.ts` | `emitSessionEvent(kind)` test helper |
| `ui/src/shell/AppShell.vue` | subscribe; `pendingExit` flow; survey-then-`completeExit` ordering |
| `ui/src/session/FocusBar.vue` | held-back strip **deleted**; DND card for focused sessions |
| `ui/src/views/TodayView.vue` | `HELD BACK WHILE YOU FOCUS` panel deleted |
| `ui/src/example/example-data.ts` | `exampleHeldBack` deleted (honesty sweep, spec risk 4) |

---

### Task 1: `FocusedModeController` — the window-state machine, pure

- [ ] Write the failing tests first (`app/test/focused-mode.test.ts`, node env, fake
  `FocusWindow` recording calls):

  | # | Given | `sync(...)` | Expect |
  |---|---|---|---|
  | 1 | fresh | `null` | nothing called — **a fresh launch restricts nothing** (fail-open, exit criterion 4's launch half) |
  | 2 | fresh | plain live snapshot | nothing called (E3) |
  | 3 | fresh | focused live | `setFullScreen(true)`, `setAlwaysOnTop(true)`, `blockSleep()` — once each |
  | 4 | restricted | focused live again (pause/resume ticks) | **no further calls** — idempotent; a re-render must not re-enter fullscreen |
  | 5 | restricted | `null` (ended) | all three released |
  | 6 | restricted | plain live (next session) | released |
  | 7 | restricted | `dispose()` | released — will-quit path |
  | 8 | fresh | `dispose()` | nothing called |

  Failure sentence for the file: *"fails if restriction ever depends on anything but the current
  snapshot, or if any transition writes anything anywhere"* — the module imports neither `fs`
  nor anything from `core`'s db layer, and a test asserts its import list stays that way (same
  shape as `import-isolation.test.ts`).
- [ ] Implement: `interface FocusWindow { setFullScreen(b): void; setAlwaysOnTop(b): void;
  blockSleep(): void; unblockSleep(): void }`; `class FocusedModeController { sync(snapshot);
  dispose() }` holding one boolean of in-memory state. Doc comment states the invariant:
  **restriction state lives in this field and nowhere else — never persisted, so process death
  releases everything by construction** (focus-enforcement §2.3).
- [ ] Probe red: make `sync` latch restricted permanently (ignore release) → tests 5–7 fail.
  Restore byte-identical. Commit: `feat(app): the focused window-state machine, failing open`.

### Task 2: wire it into main — and automate the fail-open exit criterion

**Design note (why the boundary, not the controller):** `SessionController` is the
twice-hardened owner of live state; adding lifecycle callbacks would re-open its orderings.
Instead every mutating invoke settles and then reconciles: in `registerIpc`, the
`startSession`/`togglePause`/`endSession` handlers get a `finally`-style
`focusedMode.sync(controller.snapshot())`. Declarative reconciliation cannot race: whatever
interleaving the controller resolved to, the window matches it afterwards.

- [ ] Real `FocusWindow` in `main/index.ts`: `setFullScreen`/`setAlwaysOnTop` on the
  `BrowserWindow`; `blockSleep` = `powerSaveBlocker.start('prevent-display-sleep')` with the id
  kept for `unblockSleep` (stop only if started — probe: double-release must not throw).
  `app.on('will-quit')` → `dispose()`.
- [ ] `registerIpc` gains `afterSessionMutation?: () => void`, called after the three session
  handlers settle (success AND failure — reconciliation reads the truth either way).
- [ ] **Crash harness extension** (`--crash-arm` already runs a focused session):
  during arm, after `focus-timer` appears, assert `win.isFullScreen() && win.isAlwaysOnTop()`
  and print `=== CRASH ARM RESTRICTED ===`; in `--crash-verify`, assert both are **false** at
  relaunch and print into the checked output. *Fails if anyone ever persists restriction state —
  masterplan exit criterion 4's kill half, automated.*
- [ ] Extend the ordinary smoke: during the focused session, `PASS/FAIL the focused window is
  fullscreen and topmost`; after end, both false. Probe red: skip the release in `sync` →
  smoke fails at the after-end check.
- [ ] Commit: `feat(app): focused sessions restrict the window, and the restriction dies with the process`.

### Task 3: the push channel — the C1 door, opened as specified

- [ ] `shared/ipc.ts`: `export const EVENTS = ['sessionEvent'] as const;` +
  `eventName = (e) => \`nerdy:evt:\${e}\`` + `export interface SessionEventPush { kind: string }`.
  Comment: *a doorbell, not a data channel — the renderer re-reads through the allowlist.*
- [ ] Main-side sender that cannot over-share:
  `pushSessionEvent(wc, kind: string): void { wc.send(eventName('sessionEvent'), { kind }) }` —
  the payload is constructed HERE from a string parameter; there is no object parameter to
  smuggle fields through. Unit test with a recording `send`: payload key set is exactly
  `['kind']`. *Fails if anyone widens the helper's signature.*
- [ ] `preload/api.ts`: `createApi(invoke, subscribe)`;
  `onSessionEvent: (cb) => subscribe(eventName('sessionEvent'), cb)` returning unsubscribe.
  `preload/index.ts` supplies the `ipcRenderer.on`-backed subscribe (listener wrapper strips
  the `event` argument — the renderer must never see `sender`).
- [ ] Surface test, edited FIRST and seen red: the key list gains `onSessionEvent`; a new
  assertion pins `EVENTS` as exactly `['sessionEvent']` — a second event has to be added in
  front of a reviewer, same as a channel.
- [ ] Commit: `feat(app): one push event, pinned like the allowlist`.

### Task 4: exit friction, main side — the allowlist widens 14 → 17

- [ ] Surface test first: add `completeExit`, `openDndSettings`, `resolveExitAttempt` (sorted) —
  seen red before any handler exists.
- [ ] `main/index.ts` close interception:

  ```ts
  let exitPromptPending = false;
  win.on('close', (e) => {
    const s = controller.snapshot();
    const focusedLive = s !== null && s.mode === 'focused';
    if (!focusedLive || isSmoke && allowSmokeClose) return;   // plain and idle close untouched (E3)
    e.preventDefault();
    if (!exitPromptPending) {
      exitPromptPending = true;
      pushSessionEvent(win.webContents, 'exit_attempt');
    }
  });
  ```

  (The smoke escape hatch is a local flag set only by the smoke runner — the flow itself must
  end the session before the window will close, same as production.)
- [ ] Handlers in `ipc.ts` (injected `exit` hooks so they stay testable without Electron):
  - `resolveExitAttempt(stay)` — **no-ops unless a prompt is pending** (writes nothing, returns
    refused=false), else: clears pending, writes
    `logSessionEvent({ sessionId, kind: 'exit_attempt', occurredAt, blocked: stay === true })`
    (E5: refused → `blocked=true`; proceeding → `blocked=false`). The session id comes from the
    controller's CURRENT snapshot, captured in main — never from the renderer.
  - `completeExit()` — no-ops unless an exit was approved (`resolveExitAttempt(false)` ran) and
    the session is now null; then `win.close()`, which passes the interception because nothing
    is live.
  - `openDndSettings()` — `shell.openExternal('ms-settings:quiethours')`, URI hard-coded, no
    arguments accepted.
- [ ] Tests (node env, fake wc/window): pending-gate (spurious resolve writes nothing — *fails
  if the gate is dropped: a compromised renderer could salt the log*); both outcomes write the
  right `blocked`; a second close while pending pushes nothing (one prompt at a time);
  `completeExit` before approval no-ops.
- [ ] Probe red: no-op the `logSessionEvent` call → the both-outcomes tests fail.
- [ ] Commit: `feat(app): exit friction - the close that costs a decision, both outcomes logged`.

### Task 5: exit friction, renderer side — `ExitPrompt` and the flow

- [ ] `Gateway` gains `onSessionEvent?(cb: (e: { kind: string }) => void): () => void` (optional
  — component tests and the fixture build without it still work); fake gateway gains
  `emitSessionEvent(kind)`.
- [ ] `ExitPrompt.vue` (ModalFrame, house rules): kicker `LEAVING?`, elapsed-time copy (E2 —
  `hhmmss` of the live snapshot, "42 minutes in — end this session and leave?"), **Keep
  studying** (primary — staying is the default-shaped choice) and **End session and leave**;
  both latched; Escape = Keep studying (dismissal must cost one interaction, and the cheapest
  interaction must be the one that keeps the session).
- [ ] `AppShell` wiring: subscribe on mount (unsubscribe on unmount); `kind === 'exit_attempt'`
  → `pendingExit = true`. Keep studying → `resolveExitAttempt(true)`, close prompt. Leave →
  `resolveExitAttempt(false)` → the EXISTING `endSession()` flow (survey and all) → when the
  survey resolves (saved or skipped) with an exit approved → `completeExit()`. One new store
  passthrough per channel, invalidating nothing (the reads that matter are pushed later, in
  P32B).
- [ ] Tests (`exit-flow.test.ts`, fake gateway emitter): prompt appears on the event; **Keep
  studying costs exactly 1 interaction** (InteractionCounter — *fails if a confirmation is added
  in front of staying, the same left-edge logic as the survey budget*); Leave runs
  resolve(false) → survey appears → skip → `completeExit` called — asserted as call ORDER on
  the fake (*fails if the window would close before the survey had its chance*); double-click
  latches.
- [ ] Probe red: drop the survey step from the leave path → the ordering test fails.
- [ ] Commit: `feat(ui): the exit prompt - keeping the session is the cheap choice`.

### Task 6: the honest DND card, and the copy sweep R1 requires

- [ ] Delete `exampleHeldBack` from `example-data.ts`; delete FocusBar's held-back strip and
  TodayView's `HELD BACK WHILE YOU FOCUS` panel (spec risk 4 — both promise notification
  counting R1 proved impossible; the honesty rule outranks the mock inventory).
  `grep -ri "held back\|notification" desktop/packages/ui/src` afterwards must show no
  suppression claims — record the grep output in the PR.
- [ ] FocusBar, focused sessions only: the DND card — kicker `NOTIFICATIONS`, copy verbatim
  from the spec: *"Windows doesn't let apps turn on Do Not Disturb. Turn it on here."*, one
  ghost button `Open Windows settings` → `store.openDndSettings()` (passthrough added to store +
  gateway; fake counts calls). Plain sessions: no card, no strip.
- [ ] Tests: card present for focused / absent for plain (*fails if the mode gate is dropped —
  a plain session would advertise a DND step nobody asked for*); the button calls the gateway
  exactly once; honesty tests still green after the deletions (they scan imports, so removing
  the module is the strong form of passing).
- [ ] Commit: `feat(ui): the honest DND card; the held-back copy R1 killed is gone`.

### Task 7: smoke, verification, PR, and the fail-open review

- [ ] Smoke additions, in order: focused window asserts (Task 2) · drive `win.close()` during
  the focused session → assert the app did NOT close, `exit-prompt` visible **in captured
  pixels** (the scrim-check pattern — a dialog beneath a topmost fullscreen window is the spec's
  risk 1, and DOM cannot see stacking) · click `exit-stay` → assert still in session, then End
  normally → Stats detail contains `Exit attempt` · second run path: close → `exit-leave` →
  survey appears → skip → the window closes (smoke asserts the close happened via the
  `closed` event, then relaunch-free exit).
- [ ] Probe the smoke red: no-op `resolveExitAttempt`'s write → the detail assertion fails.
- [ ] Full verification, all exit codes shown: `npm test`, `typecheck`, `lint`, `verify:sqlite`,
  `verify:builds`, `smoke`, `smoke:test`, `verify:crash` (now carrying the fail-open asserts).
- [ ] PR with the probe table and the copy-sweep grep output.
- [ ] **Dispatch the independent review — target: the fail-open path.** Brief:
  > `focused-mode.ts`, its wiring in `main/index.ts`, and the crash-harness assertions. Find a
  > sequence of crashes, mode switches, races between `sync()` calls, or recovery orderings
  > that leaves any restriction standing after the session that justified it is gone — or that
  > leaves an `exit_attempt` unlogged while the prompt was shown. Fail-open is
  > focus-enforcement §2.3; it is the one place a defect harms a user rather than a metric.
  > Probing red proves the failure I thought of. You are being asked about the one I did not.
- [ ] Apply findings, re-probe, squash-merge, update the handoff.

## Verification commands

```bash
cd desktop && npm test > test.log 2>&1; echo "test=$?"
npm run typecheck > tc.log 2>&1; echo "tc=$?"; npm run lint > lint.log 2>&1; echo "lint=$?"
cd packages/app && npx electron-vite build > build.log 2>&1; echo "build=$?"
npm run smoke > smoke.log 2>&1; echo "smoke=$?"; npm run smoke:test > smoket.log 2>&1; echo "smoket=$?"
npm run verify:crash > crash.log 2>&1; echo "crash=$?"
```
