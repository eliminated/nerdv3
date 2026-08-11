# P32 — Focused mode, Tier 1: the focused window, exit friction, and the escape log

**Date:** 2026-08-11 · **Phase:** 3 (masterplan §7) · **Plan id:** P32, slices **P32A / P32B**
(+ a gated **P32C**) · **Prerequisite:** the R1 spike
(`2026-08-11-phase3-r1-focus-assist-spike.md`), which fixed the notification scope.

## 0. Scope in one paragraph

Focus mode stops being a label. Choosing **Focus** in the mode prompt puts the session in a
borderless fullscreen, always-on-top window with the display kept awake; leaving the window is
detected and logged as `app_switch` with a gentle return prompt; closing the app mid-session
costs a friction step whose refusal is logged as `exit_attempt` with `blocked = true`; a
Do-Not-Disturb deep link with honest copy replaces the notification suppression Windows will not
give us; and every restriction fails **open**. Streak weighting (Phase 5) will read this log —
that is why the rows matter.

## 1. Decisions taken with Isaac / ⚠️ OPEN for Isaac

Two flagged before drafting; recommendations inline, neither blocks P32A:

- **E1 — `idle_timeout`'s threshold `N`.** Masterplan: "chosen from real data alongside D2, not
  guessed." **Recommendation: honour that literally** — ship P32A/P32B *without* `idle_timeout`,
  let real focused sessions accumulate `app_switch`/`exit_attempt` rows, then fix `N` and D2
  from the observed distribution and ship `idle_timeout` as **P32C**. Detection is one call
  (`powerMonitor.getSystemIdleTime()`); the threshold is the only hard part, and guessing it
  poisons the dataset D2 needs.
- **E2 — "remaining time" in prompts.** Masterplan's return prompt "shows remaining time", but
  schema v1 has **no `planned_duration_s`** and the freeze permits only additive change.
  **Recommendation: show ELAPSED time** ("42 minutes in — still going?") and defer planned
  durations to the phase that owns planning (U3/Phase 6). An additive column just for prompt
  copy is schema surface without a consumer.

Decided during design (not re-litigated later):

- **E3 — plain sessions are untouched.** `mode = 'plain'` keeps the normal window. The window
  state machine keys on the live session's mode, nothing else.
- **E4 — `app_switch` rows are written on RETURN, one per completed switch-away**, mirroring the
  one-row-per-completed-pause law. If the session ends first, the row is written at end with the
  duration up to that point. No row while the switch-away is still in progress; blur while
  **paused** logs nothing (a paused user is expected to leave).
- **E5 — the exit prompt logs BOTH outcomes.** Refused → `exit_attempt, blocked = true`.
  Proceeded → `exit_attempt, blocked = false`, then a normal `user_ended` end, then close.
  focus-enforcement.md §7 compares "blocked vs successful escapes", which needs both rows.
- **E6 — `notification` rows have NO producer in Tier 1.** The app emits no notifications and
  Windows will not let us suppress anyone else's (R1). The kind stays in the vocabulary,
  unwritten — the honesty rule forbids logging suppression that never happened.

## 2. What already exists, and is load-bearing here

- **`sessions.mode` is already recorded** (`'plain' | 'focused'`) — Phase 2 shipped it, the mode
  prompt writes it. P32 *reads* it; no schema change of any kind.
- **The `kind` vocabulary is already closed** over exactly the seven documented kinds, and
  `logSessionEvent({ sessionId, kind, occurredAt, durationS?, blocked? })` already exists with
  the write-confinement guard around it. **`detail` remains written by nothing** — Tier 1 needs
  `blocked`, which is its own column. The Phase-2 worry that Phase 3 would need to widen for
  `detail` dissolves: nothing in Tier 1 carries information beyond kind + duration + blocked.
- **Decision C1 was shaped for this moment**: main is about to become the first process that
  writes while the renderer watches. Push is ONE call site into the existing `invalidate()` —
  that promise is now cashed (§5).
- **Electron built-ins cover every native need. Tier 1 ships NO native module:**
  `BrowserWindow.setFullScreen/setAlwaysOnTop` (window state) · `powerSaveBlocker.start('prevent-display-sleep')`
  (replaces direct `SetThreadExecutionState`, same OS call underneath) · window `blur`/`focus`
  events (`WM_ACTIVATE` underneath) · the window `close` event (exit interception) ·
  `powerMonitor` `'lock-screen'`/`'unlock-screen'` (`device_locked`) and `getSystemIdleTime()`
  (P32C) · `shell.openExternal('ms-settings:quiethours')` (the deep link, verified in the R1
  spike).

## 3. The two PRs (and the gated third)

Both into `main`, squash-merged, locked workflow. Every task TDD'd, every guard probed red.

### P32A — `feat/p32a-focused-shell` — the focused window and exit friction

1. **`FocusedModeController`** in `app/src/main/` — a pure module owning the window-state
   machine, driven by session lifecycle events and an injected `FocusWindow` interface
   (`setFullScreen`, `setAlwaysOnTop`, `blockSleep`, `unblockSleep`), so every transition is
   testable without Electron. Focused session live → fullscreen + topmost + sleep-block; end /
   crash-recovery / plain session → all released.
2. **Fail-open, stated as an invariant with a test**: no restriction is ever persisted — the
   controller holds state in memory only, so process death releases everything by construction.
   The recovery path (which closes crashed sessions at launch) must start the window UNRESTRICTED
   even when the crashed session was focused. Masterplan exit criterion 4 verbatim.
3. **Exit friction.** While a focused session is live, window close is intercepted in main and
   pushed to the renderer; the Modernist dialog offers **Keep studying** (logs
   `exit_attempt, blocked = true`, stays) and **End session and leave** (logs
   `exit_attempt, blocked = false`, ends normally — survey included — then closes). Elapsed time
   in the copy (E2). Plain sessions and idle windows close untouched.
4. **The push channel** (§5) — introduced here because exit friction is its first consumer.
5. **The DND card** in the focused UI: deep link + the honest copy — *"Windows doesn't let apps
   turn on Do Not Disturb. Turn it on here."* — replacing FocusBar's stamped held-back strip for
   focused sessions (the strip claimed Phase 3 would count held notifications; R1 killed that.
   The stamp copy must change in this PR — the honesty rule outranks the mock inventory).
6. Smoke extension: a focused session asserts `isFullScreen() && isAlwaysOnTop()` while live and
   both false after end; the exit-friction path probed red (a no-op `exit_attempt` write must
   fail it).

### P32B — `feat/p32b-escape-log` — the escapes, written and shown

1. **`app_switch`**: window blur while a focused session is RUNNING starts a switch-away; focus
   return writes the row with its duration (E4) and shows the return prompt ("Back. 42 minutes
   in — still going?" — dismiss in one interaction; it must never cost more than the escape did).
2. **`device_locked`** via `powerMonitor`, same completed-event shape (lock → unlock, one row).
3. **Push-driven freshness**: the main-process writes invalidate the renderer's `sessionDetail`
   through the channel — the C1 one-call-site promise, tested by counting gateway reads exactly
   as the invalidation map is.
4. Stats detail already renders these kinds (`interruptionLabel` has carried them since P31C).
5. The masterplan exit criteria for Phase 3 close here, except `idle_timeout`.

### P32C — gated on E1 — `idle_timeout`

`powerMonitor.getSystemIdleTime()` polled from main while a focused session runs; `N` fixed from
the real P32A/B data alongside D2; one row per completed idle stretch. Not scheduled until the
data exists.

## 4. The push channel (the C1 door, opened deliberately)

The preload widens from invoke-only to **one** subscription surface:

- `shared/ipc.ts` gains `EVENTS = ['sessionEvent'] as const` beside `CHANNELS` — a separate,
  equally hand-enumerated list. The surface test pins **both** lists in all three places.
- Preload: `onSessionEvent(cb: (e: SessionEventPush) => void): () => void` — subscribe returns
  unsubscribe. `SessionEventPush` is `{ kind: string }` **and nothing else**: no title, no
  process name, no payload that could carry identity. The renderer re-reads what it needs
  through the existing allowlisted reads; the push is a doorbell, not a data channel.
- Renderer: `AppRoot` hands the subscription to the store; the handler is
  `store.sessionDetail(...)`/`activeSession` invalidation plus the two prompts (exit, return) —
  one call site, as C1 promised.
- The privacy line is unmoved: the pushed `kind` comes from the closed set, main-side, and the
  write-confinement guard already covers the writer. A test asserts the push payload type has
  exactly one key — the same three-places discipline as the allowlist.

## 5. What Tier 1 deliberately does NOT do

No keyboard hooks, no window enumeration, no reading of any other window's title or process name
(the privacy line makes identity unrepresentable; nothing here weakens that) · no blocking of
app switching — detection and friction only (Tier 1 ceiling, masterplan decision 6) · no
notification-state claims in either direction (R1) · no `planned_duration_s` (E2) · no Ultra —
the mode prompt's Ultra row stays disabled with its honest copy.

## 6. Tests, named by their failure

- Window-state machine: every transition table row, plus **"a crashed focused session leaves no
  restriction at next launch"** — fails if anyone persists fullscreen/topmost state.
- Exit friction: refused → one `blocked = true` row and the window stays; proceeded → one
  `blocked = false` row, a `user_ended` session, a survey prompt, then close. Double-activation
  latched (the End-latch lesson). Probed red by making the `exit_attempt` write a no-op.
- `app_switch`: one row per completed switch-away with a real duration; **none while paused**
  (E4); none for plain sessions (E3). The mirror-ordering test for a blur racing session end.
- Push: counting gateway reads proves the doorbell invalidates exactly what it names; a test
  pins the payload to `{ kind }` alone.
- Smoke: the focused flow end-to-end with window-state assertions, plus the scrim-style checks
  where DOM cannot see.

## 7. Risks

1. **Fullscreen + alwaysOnTop vs the exit dialog** — the dialog must render INSIDE the focused
   window (it does — it's the renderer's Modernist dialog), or it would appear beneath the
   topmost window and the app would look hung. The smoke asserts the dialog is visible in the
   captured pixels, not just present in DOM.
2. **Blur storms** (Win+Tab flicker, screenshots tools) — debounce: a switch-away shorter than
   1s is not an interruption (provisional floor, recorded; D2 will refine it — this is not `N`).
3. **`capturePage` compositor races** are known from the scrim check; every pixel assertion
   inherits its double-rAF + settle pattern.
4. **The held-back strip copy** claimed a capability R1 killed; it changes in P32A. Grep for
   other copy claiming notification suppression before PR-1 merges.

## 8. Execution

Hybrid, Isaac's standing choice: inline by default, **one dedicated independent review target —
the fail-open path** (P32A item 2): "find a sequence of crashes, mode switches and recoveries
that leaves a restriction standing or an `exit_attempt` unlogged." It is the safety rule
(focus-enforcement §2.3) and the only piece where getting it wrong harms a user rather than a
metric. The interaction-budget machinery from P31C is reused for the return prompt's
one-interaction dismissal.
