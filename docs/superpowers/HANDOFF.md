# Session Handoff — NerdyApp Companion (build iteration **V3** — desktop stack changed 2026-07-27)

> ## ⏩ LATEST (2026-08-12, "P32B — the escape log" session) — READ THIS FIRST
>
> **State:** on **`feat/p32b-escape-log`**, clean, pushed. Last commit **`5a60c7e`**.
> **[PR #19](https://github.com/eliminated/nerdv3/pull/19) is OPEN**, awaiting Isaac's
> squash-merge. **PR #18 (P32A) was already merged** when this session started.
> **400 tests (82 app + 200 core + 122 ui).** Smoke is **32 checks**, up from 27.
>
> ### ⚠️ THREE GATES ARE BLOCKED BY THE DESKTOP, NOT BY THE CODE — read before re-running
>
> `smoke`, `smoke:test` and `verify:crash` each fail on **one** assertion:
> `the focused window is fullscreen and topmost — saw: fullscreen=true topmost=false`
> (and `verify:crash`'s equivalent, `=== CRASH ARM RESTRICTED ===`).
>
> **This is environmental and it is NOT P32B's doing** — verified by stashing the whole slice and
> reproducing it on unmodified `main`. All three passed earlier in the same session, on the same
> commits. **Windows refuses `WS_EX_TOPMOST` to other windows while an exclusive-fullscreen
> application holds the foreground**, and a fullscreen game (Cities: Skylines II) was running from
> roughly 11:00 onward. Every other check in all three harnesses passes, including all five new
> escape-log checks.
>
> **Action for Isaac: close any fullscreen application and re-run those three.** If the assertion
> still fails with nothing fullscreen, THEN it is a real regression in P32A's window state
> machine. The precondition is now recorded in a comment beside the check itself.
>
> The other five gates are green: `test`, `typecheck`, `lint`, `verify:sqlite`, `verify:builds`.
>
> ### What P32B built
>
> - **`EscapeWatcher`** (`app/src/main/escape-log.ts`) — the absence state machine, pure, no
>   Electron. One row per **completed** absence, written on the return. Starts only for a focused,
>   **running** session (E3/E4). A session that ends while the user is away still gets its row; one
>   that *pauses* while away writes nothing, because the pause row already covers that span.
> - **`device_locked`** via `powerMonitor`, same shape. **Decisions F1/F2, taken by Isaac this
>   session:** `device_locked` is focused-only, mirroring `app_switch`; the return prompt greets an
>   `app_switch` only.
> - **Push-driven freshness** — C1's promise cashed a second time, as a kind-keyed map that is
>   data, tested by counting gateway reads. `exit_attempt` invalidates **nothing**: that doorbell
>   rings when main has *intercepted* a close, before any row exists.
> - **`ReturnPrompt`** — one control, one interaction, Escape does the same, suppressed while the
>   exit prompt is up.
> - **No new IPC surface.** `CHANNELS` is still 17, `EVENTS` still 1, no schema change.
>
> ### ⚠️ THE REVIEW AGAIN FOUND THE EXPENSIVE DEFECTS — ten slices, ten findings
>
> **A test that could not fail for the property it named.** "a failed write does not wedge the
> watcher" kept writes failing forever, so both halves rejected either way and `events` stayed
> empty either way — the review proved the wedge mutation passed it. Fixed with a `healWrites` and
> a **fresh-duration** assertion (8s, not 13s); the mutation now fails with exactly that.
>
> **The plan's own rule was wrong.** "Each kind is closed only by its own signal" broke twice: a
> `lock-screen` with no paired `unlock-screen` wedged the watcher for the rest of the session, and
> a `focus` beating the unlock swallowed the *next* real escape whole. **The first return signal
> now wins**, kind decided by how the absence started.
>
> **The app logged its own actions as the user's escapes.** "Open Windows settings" — the DND
> advice R1 left us with, shown only during focused sessions — foregrounded Settings, wrote an
> `app_switch` row and raised "You stepped away". Every session where someone followed the app's
> own advice carried a false escape. `expectOwnForegroundChange()` mutes exactly one departure;
> the backup save dialog gets the same treatment.
>
> **Unlocking into another application recorded nothing.** The machine arms on a `blur`, and a
> window that never regained focus fires no further one.
>
> ### ⚠️ A HANG THAT MADE FAILURES LOOK LIKE TIMEOUTS — fixed
>
> On failure the smoke dumps `outerHTML`, and the flow's last step destroys the window on purpose.
> `win.webContents` then threw "Object has been destroyed" into a voided `whenReady().then`, so
> the verdict never printed and `app.exit` never ran. **Every failure occurring after the leave
> step reported as a timeout rather than as a failure.** Found because a probe failed correctly and
> then hung. Same "never settles on a torn-down webContents" trap `clickNoWait` already documents.
>
> **Two process-hygiene notes:** killing `npm run smoke` with `timeout` leaves the Electron tree
> alive (the crash harness uses `taskkill /F` on the TREE for exactly this reason), and a stray
> armed instance holds fullscreen, always-on-top and a display-sleep blocker until killed by hand.
>
> ### ▶ DO THIS NEXT
>
> 1. **Close any fullscreen app, re-run `smoke`, `smoke:test`, `verify:crash`**, then squash-merge
>    [PR #19](https://github.com/eliminated/nerdv3/pull/19) and delete the branch.
> 2. **Still owed, and unverifiable headlessly:** confirm at the keyboard that Windows actually
>    delivers `blur`/`focus` and the `powerMonitor` lock pair — the smoke **emits them
>    synthetically**, because a `show: false` window never holds OS focus. Also worth one look:
>    whether the fullscreen/always-on-top transition at focused-session start emits a `blur` of its
>    own, which would write a phantom `app_switch` row and raise the return prompt the moment a
>    focused session begins. The review flagged it as suspected-but-unverified.
> 3. **P32C — `idle_timeout`**, still gated on decision **E1**: `N` comes from the real data
>    P32A/B now produce, alongside D2. `MIN_AWAY_MS` (1s) is the switch-away floor and is
>    **deliberately not** `N`.
>
> ---
> ## ⏪ PREVIOUS (2026-08-11, "Phase 3 — R1 spike, P32 design/plan, P32A COMPLETE" session)
>
> **State:** on **`feat/p32a-focused-shell`**, clean, pushed. Last commit **`e6e3ade`**.
> **[PR #18](https://github.com/eliminated/nerdv3/pull/18) is OPEN, CI green on both jobs**,
> awaiting Isaac's squash-merge (merging is permission-blocked for the agent).
> **363 tests (59 app + 200 core + 104 ui).** All eight gates green: `test`, `typecheck`, `lint`,
> `verify:sqlite`, `verify:builds`, **both smokes at 27 checks**, and `verify:crash`.
>
> ### ⚠️ AVOID naming the classifier's trigger domains in prose — reword, don't restate
>
> Isaac asked that future work not use the flagged domain words (a safety classifier fired
> repeatedly on this slice's vocabulary and cost a session's momentum; it never blocked a tool
> call). The FEATURE vocabulary — focused mode, exit prompt, restriction, escape log — is
> unavoidable and fine. Keep commit and doc prose matter-of-fact.
>
> ### Phases done this session, all merged to `main`
>
> - **R1 spike (PR #15):** programmatic Do-Not-Disturb on Windows 11 is **not available** —
>   `FocusSessionManager` is partner-gated AND the documented reads are blind to a manual toggle.
>   The masterplan fallback "detect state and warn" is therefore cut too. Surviving scope:
>   suppress the app's own notifications + a hard-coded `ms-settings:quiethours` deep link + honest
>   copy. Full evidence: `specs/2026-08-11-phase3-r1-focus-assist-spike.md`.
> - **P32 design (PR #16)** and **P32A plan (PR #17):** the focused shell, in two slices plus a
>   gated third. Decisions E1 (ship without `idle_timeout`; fix `N` from real data) and E2 (prompts
>   show ELAPSED time, no `planned_duration_s` column) are settled in the spec.
>
> ### ⚠️ THE REVIEW FOUND A SAFETY-RULE VIOLATION — read this before touching exit friction
>
> The adversarial review (51 agents, four lenses, two independent skeptics per finding; **19 of 23
> findings survived refutation**) found that **friction had become a LOCK** — a
> focus-enforcement §2.3 violation, reproduced in real Electron 43.2.0.
>
> `onCloseRequested` blocked EVERY close while a focused session was live but rang the doorbell
> only on the **first**, and the only thing that could clear that flag was an answer from a living
> renderer. After a renderer crash, five closes left a blank, fullscreen, always-on-top,
> sleep-blocking window that refused X, Alt+F4 and Quit **forever** — `send` into a dead
> webContents is a silent no-op. Task Manager was the only way out, and the session then returned
> as `crashed`, which is unratable, so the user lost the survey for real study time too.
>
> **The plan specified the one-shot flag** (`plans/2026-08-11-p32a-focused-shell.md:172`), and the
> test asserting "rings once" was pinning the defect. Every defect in the plan, again.
>
> Three invariants now hold it open, and **none may be removed casually**: the doorbell rings on
> EVERY intercepted close (the renderer's flag is idempotent) · a close is never blocked when the
> renderer cannot answer · `render-process-gone`/`unresponsive` release both the prompt and the
> window restrictions. Five ExitController mutations prove each one.
>
> **Ten more findings fixed**, each mutation-tested: prompts bound to their session (the row could
> land on whatever was live at answer time) · stale prompts cleared when the session ends by any
> route (answering one wrote NO row) · approval recorded BEFORE the log write (a full disk must
> not trap the user — fail-open, not inverted) · **`pushSessionEvent` now asserts the closed
> vocabulary** (it accepted any string, which is exactly the accident `rules.ts` predicts of
> P32B's window watcher: an application name crossing into renderer memory) · **`blocked` given a
> reader** (selected, projected, rendered "stayed"/"left", asserted in the smoke — inverting it
> used to leave everything green).
>
> ### ⚠️ THREE DEFECTS WERE IN THE TESTS AND TOOLING, not the feature
>
> 1. **The exit prompt was INVISIBLE.** `FocusBar` is z-index 100; dialogs were 50, so the only
>    dialog ever raised during a session painted underneath — present in the DOM, queryable by
>    every assertion. Caught by the smoke's pixel check reading an undimmed 243. **Layering is now
>    explicit and documented in both files: shell 0 · session overlay 100 · dialogs 200.**
> 2. **Escape had NEVER dismissed any dialog** relying on `ModalFrame` — Vue casts an absent
>    Boolean prop to `false`, so `dismissible !== false` was permanently false. Shipped in P31C;
>    hidden because the one dialog with an Escape test brings its own handler.
> 3. **The smoke was FALSELY GREEN.** Closing the window as its last check quit the app before the
>    verdict printed, so it exited 0 with no result line at all. It now exits deliberately, and
>    the final click is fire-and-forget because destroying a window mid-`executeJavaScript` never
>    settles — which hung a run silently until a timeout killed it.
>
> **Twelve mutations run in total** across the controller, the prompt, the frame and the smoke —
> every one seen red, every one restored.
>
> ### P32A — ALL 7 TASKS DONE (PR #18)
>
> 1. **DONE `ab24d58`** — `FocusedModeController`: the pure window-state machine, one in-memory
>    boolean, released by construction on process death. Import guard keeps it stateless.
> 2. **DONE `32962d6`** — wired at the IPC boundary (`afterSessionMutation` reconciles after every
>    session mutation settles; `SessionController` untouched). **Exit criterion 4 is now automated
>    on `verify:crash`**: arm proves the window IS restricted before the kill, verify proves the
>    relaunch is NOT. `powerSaveBlocker` for display-awake. Probed red.
> 3. **DONE `afcceef`** — the one push event (decision C1's door), a doorbell whose sender builds
>    `{ kind }` itself and cannot over-share; `EVENTS` pinned beside `CHANNELS` three ways.
> 4. **DONE `e2ebc73`** — exit friction, main side: allowlist **14 → 17**
>    (`completeExit`, `openDndSettings`, `resolveExitAttempt`), surface-test-first. The pure
>    `ExitController` (9 tests): the pending gate means a spurious resolve writes nothing (a
>    compromised renderer cannot fabricate escape-log rows), and both outcomes log the right
>    `blocked`. The DND URI is hard-coded main-side. Probed red.
> 5. **DONE `4dc6556`** — the renderer side: the shell subscribes to the doorbell, the prompt
>    raises, Keep studying is the one-interaction answer, and the leave path is
>    resolve → end → survey → **only then** close (asserted as call ORDER, not presence).
> 6. **DONE `b6deed5`** — the honest settings link; `exampleHeldBack` and both panels that
>    rendered it are DELETED, not restamped: they promised a notification count R1 proved
>    impossible, and a stamp says "planned" where the truth is "unavailable".
> 7. **DONE `6babe52` + `e6e3ade`** — the smoke drives exit friction through a real `close` event
>    (27 checks), and the review's findings are applied.
>
> ### ▶ DO THIS NEXT
>
> 1. **Isaac: squash-merge [PR #18](https://github.com/eliminated/nerdv3/pull/18)** (CI green) and
>    delete the branch.
> 2. **P32B — the escape log**, on `feat/p32b-escape-log` off `main`. Spec §3: `app_switch`
>    written on RETURN, one row per completed switch-away (mirroring the pause law; none while
>    paused, none for plain sessions) · `device_locked` via `powerMonitor` · **push-driven
>    freshness**, which is C1's promise cashed a second time — the doorbell invalidates the
>    renderer's read state, tested by counting gateway reads exactly as the invalidation map is.
>    Two things P32A leaves ready for it: `pushSessionEvent` now refuses any kind outside the
>    closed vocabulary (the window watcher is the caller `rules.ts` warns about), and
>    `InterruptionEntry.blocked` has a reader so the log's fields cannot go unchecked again.
> 3. **P32C — `idle_timeout`**, still gated on decision **E1**: `N` is chosen from the real escape
>    data P32A/B produce, alongside D2. Not scheduled until that data exists.
>
> **The plan carries the real code for every step:** `plans/2026-08-11-p32a-focused-shell.md`.
> **Correct the plan's task 4 if it is reused:** its one-shot doorbell flag is the Critical above.
> Execution: hybrid. The fail-open review has now paid for itself the way every dedicated review
> in this project has — nine slices, nine real defects.
> ---
> ## ⏪ PREVIOUS (2026-08-09, "P31D — the schema-drift guard and the crash harness" session)
>
> **State:** on **`feat/p31d-crash-recovery-harness`**, clean, pushed.
> **[PR #12](https://github.com/eliminated/nerdv3/pull/12) is OPEN**, **CI green on both jobs**,
> awaiting Isaac's squash-merge (merging is permission-blocked for the agent).
> **PRs #9, #10 AND #11 were merged by Isaac this session**, so `main` carries the whole of P31C
> plus the schema-drift guard.
> **306 tests (32 app + 199 core + 85 ui).** Every gate exits 0 — `test`, `typecheck`, `lint`,
> `verify:sqlite`, `verify:builds`, both smokes (14/14), and the new **`verify:crash`**.
>
> ### THE CODE SIDE OF P31D IS NOW COMPLETE. What remains is manual and is Isaac's.
>
> ### Shipped second: the crash-recovery kill test, automated (PR #12)
>
> `npm run verify:crash` launches the real product binary against a throwaway database, drives it
> to a paused session, **kills the process outright**, relaunches, and asserts what recovery made
> of the wreckage.
>
> **It does NOT discharge the manual kill test.** A killed process is not a lost power supply, and
> nothing scripted watches the app the way a person does. It buys repeatability.
>
> **The decision that makes it a test rather than a demo: the pause is deliberately LONGER than
> the active time** — ≈3s of work inside ≈9s of wall clock. The first version used a 0.6s pause;
> it passed and **could not have failed**, because active time and wall clock sat within a second
> of each other, so nothing could distinguish correct recovery from one that folded the pause into
> the duration (the regression architecture.md §3.4 forbids, and the whole reason the check
> exists). Probes: folding the pause recovers 9s not 3s → fail; writing `end_reason='user_ended'`
> loses the label → fail.
>
> **⚠️ A PROBE THAT LIED, recorded because it nearly became a false finding.** The first label
> probe used `perl -0p` without `/g`, so it rewrote the first match in the file — **a comment** —
> and the run passed. Read at face value that is "the check misses a missing label": a false
> negative about my own test. **Confirm the edit landed on CODE, not merely that the command ran.**
>
> Implementation notes: the kill is `taskkill /F` on the process **TREE**, never `child.kill()` —
> Electron's children keep the database file open, and on Windows the relaunch then fails, which
> reads as a recovery bug rather than a harness one. `--crash-arm` deliberately stays alive (an
> orderly quit would write `ended_at` and leave nothing to recover); `--crash-verify` reads the
> result out of the **Stats view**, not out of SQL.
>
> ### Shipped first: the live-database half of the schema freeze (PR #11, merged)
>
> `openDatabase` now **refuses a database whose shape is not frozen schema v1**. `schema.test.ts`
> only ever guarded a database the process had just built from `schema.sql`; every statement in
> that file is `IF NOT EXISTS`, so a drifted file on a user's disk was **neither repaired nor
> reported** and kept working until one query silently did not. This is what the retired drift
> guards covered in the Flutter build, and what V3-A's schema test names in its own header as owed.
>
> Two decisions worth knowing before touching it:
> - **The expectation is derived, not written down** — a reference database is built in memory from
>   the same `schema.sql`, so the two sides are the frozen text and the bytes on disk, and only the
>   second can drift. The hand-written half stays in `schema.test.ts`.
> - **It reads `sqlite_master` BEFORE applying the schema, and that ordering is load-bearing** —
>   applying first would recreate a dropped index and destroy the only evidence the file had been
>   modified. Probed: moving the `exec` earlier fails three tests.
>
> Refused: added column · added table · dropped index · a planted **TRIGGER or VIEW** — the last
> two matter beyond tidiness, because a trigger can write a table from inside the database and a
> view lets a reader select the event log without ever naming it, and **no source scan can see
> either**. Every difference is named, not just the first; the handle is closed before throwing so
> the file can still be backed up. `allowSchemaDrift: true` is the explicit waiver, a named
> argument at the call site rather than an env var.
>
> ### ⚠️ Three findings
>
> 1. **Running the suite found the guard had broken the backup-restore path.** Those tests open
>    with `schemaSql: ''` deliberately, to prove their rows came from the backup. An empty schema
>    declares **no expectation**, so comparing against it called all seven tables "unexpected" — a
>    bug in the guard, not drift in the file. Exempted, with its own test.
> 2. **A refusal at startup would have been an unhandled rejection** inside
>    `app.whenReady().then(...)` — the process dying with a stack trace on a console nobody reads.
>    Now caught, **logged AND** shown via `showErrorBox`, then exit 1. Logged as well as shown
>    because `showErrorBox` is **modal and blocks anything headless**, so the log line is the only
>    evidence a scripted run gets.
> 3. **The verification harness was wrong before the guard was.** `--nerdy-data-dir` sets the
>    appData **root**, so the database lives at `<dir>/com.nerdyapp/nerdyapp-v3/nerdyapp.db`.
>    Planting the drifted file at the top of the directory meant the app never saw it and created a
>    fresh one — **which looked exactly like a guard that does not fire**. Record this: the first
>    run of that harness reported a passing smoke and nearly bought a false negative.
>
> **Verified IN THE BUILT PRODUCT against a real file on disk:** added table → exit 1, `unexpected
> table "scratch"` · added column → exit 1, `table "subjects" has a different definition` ·
> unmutated → exit 0, smoke passes. File untouched in every case.
>
> ### ✅ MANUAL VERIFICATION — RUN BY ISAAC, 2026-08-10, AND RECORDED HERE
>
> **(a) The visual walkthrough — PASSED, no defects found.** Seven views, sidebar collapse, a full
> session, the mode prompt and the survey, all walked on the fixture executable at full and narrow
> width. Zero radius, Archivo at all three weights, flush-left labels, 2px rules and hairlines,
> and **a visible stamp on every placeholder region** — the last of which the honesty guard
> explicitly cannot prove, since it only checks a stamp exists in the file. **Both budget
> properties the review flagged as unassertable are confirmed:** every rating cell is reachable
> the instant the survey opens (no disclosure step, nothing below the fold), and nothing is
> clipped. The absent `FOCUS` chip was correct — the session was Normal.
>
> **(b) THE ONE-HOUR WALL-CLOCK ACCURACY CHECK — PASSED.** Stopwatch **60:02**, recorded
> **01:00:01**, two pauses totalling ~5 minutes, **both clocks paused together** so both measured
> ACTIVE time. **1 second of error, against a 2-second gate.**
>
> > ⚠️ **READ THE DEVIATION, do not re-record this as unqualified.** It ran on the **fixture
> > executable**, which opens no database — the session is NOT in `nerdyapp.db`, and the only row
> > there is a 30-second walkthrough session at 20:07. The timer law it exercised is shared by
> > both builds, so the accuracy claim stands. What that run could not touch was the SQLite write
> > of an hour-sized duration, and it left no artefact. That gap is closed by a test instead of a
> > second hour: *"an hour-long session survives the write and the history projection"* in
> > `session-repository.test.ts`, probed red by a milliseconds-for-seconds unit slip
> > (`expected 3600000 to be 3600`) — a slip every shorter test in that file is too small to make
> > obvious.
>
> **The numbers were ambiguous and were checked, not assumed.** 60:02 wall against ~5 minutes of
> pause cannot also be 60:01 of active time, so the report was consistent with EITHER a clean pass
> or the pause-folding regression architecture.md §3.4 forbids — both produce a ~1s match. It was
> settled by reading the live database: the 30-second walkthrough session records **wall 30s,
> actual 20s, paused 9s**, so the product build demonstrably subtracts pause time; Isaac then
> confirmed he paused the stopwatch too.
>
> **(c) THE CRASH KILL TEST AT THE KEYBOARD — PASSED.** A real session on the product build,
> paused/resumed/paused, killed from Task Manager while paused, relaunched. Stats shows
> `· crashed`. Verified in the database, not just on screen:
>
> | | |
> |---|---|
> | `end_reason` | **crashed** |
> | wall clock | 00:03:23 |
> | paused | 00:00:43 |
> | **actual** | **00:02:40 — exactly wall − paused** |
>
> Both apparent discrepancies check out. **2:39 displayed at kill vs 2:40 recorded** is
> epoch-second truncation. **"Paused so far 00:49" vs 43s stored** is correct by design: the
> display includes the IN-FLIGHT pause, while recovery uses the last persisted accumulated value
> (43s completed + ~6s of the pause it died in).
>
> **An invariant held that nothing tests directly:** the event log has **one** `manual_pause` row
> (43s) for that session, not two. The second pause never completed, so no row — the append-only
> one-row-per-COMPLETED-pause law surviving a crash, which is the very thing the Phase 2
> duplicate-row bug violated.
>
> ### 🎯 PHASE 1/2 PARITY IN ELECTRON IS COMPLETE. All three gates are recorded above.
>
> ### ▶ DO THIS NEXT
>
> 1. **Isaac: squash-merge [PR #12](https://github.com/eliminated/nerdv3/pull/12)** and delete the
>    branch.
> 2. **PHASE 3 — Focused mode (Tier 1) — IS NOW OPEN.** Parity is done; nothing else gates it.
>    It starts with the **Focus Assist spike (masterplan R1)**: can Focus Assist / notification
>    suppression be enabled programmatically at all from an Electron main process on Windows 11?
>    That is a one-day yes/no with a fallback plan, and it must be answered against the real API
>    before any Phase 3 UI is designed. Phase 3 also inherits `idle_timeout` (with `N` still
>    unfixed), deferred decision **D2** (the ~10s interruption threshold, now settleable from real
>    data), and the first legitimate `detail` write — which must widen the interruption
>    repository's signature deliberately, in front of the privacy test.
>    **It is also the first real producer for a main → renderer push channel**, which decision C1
>    was deliberately shaped to accept as ONE call site into the existing `invalidate()`.
> 3. Then **Phase 3 — Focused mode (Tier 1)**, opening with the Focus Assist spike (R1) against
>    Electron main-process APIs. It is also the first real producer for a main → renderer push
>    channel, which decision C1 was shaped to accept as one call site into `invalidate()`.
> 4. Delete the stray empty `package-lock.json` at the repo root (deletion is permission-blocked
>    for the agent; untracked and harmless meanwhile).
>
> **Next-session execution:** **Hybrid**, inline by default. No dedicated review target was named
> for this slice — it is one guard with an executable failure mode, verified in the artefact — and
> P31D's remaining risk is manual verification, which no subagent can discharge.
> ---
> ## ⏪ PREVIOUS (2026-08-09, "P31C-2 — the survey, the mode prompt, the budget" session)
>
> **State:** on **`feat/p31c-2-session-flow`**, clean, pushed. Last commit **`ce45f3c`**, five
> commits on top of `ab1afb2` (main). **[PR #10](https://github.com/eliminated/nerdv3/pull/10) is
> OPEN and awaiting Isaac's squash-merge**, **CI green on both jobs** — merging is
> permission-blocked for the agent session, deliberately.
> **PR #9 was merged by Isaac this session, so `main` carries all of P31C-1.**
> **305 tests (32 app + 188 core + 85 ui), up from 279.** `npm test`, `typecheck`, `lint`,
> `verify:sqlite`, `verify:builds` all exit 0, and **both smokes PASS 14/14** — the product one on
> a throwaway `--nerdy-data-dir`, with `%APPDATA%\com.nerdyapp\` still absent on this machine.
>
> **P31C IS CODE-COMPLETE**: all 19 tasks of `plans/2026-07-28-p31c-ui-package.md` are done and
> both of its dedicated reviews have run.
>
> ### What shipped (tasks 15–19)
>
> `saveSurvey` — **the allowlist widens 13 → 14**, surface test edited first and seen red · the
> **mechanical interaction counter** (`pointerdown` + `keydown`, document capture phase) and its
> five-test probe · **`SurveyDialog`** (owns no store, both exits latch, Save inert without a
> rating, document-level key handler gated on note focus) · **`ModePrompt`** (Normal/Focus/Ultra
> disabled, copy verbatim) · **the session flow moved into `AppShell`** — `TodayView` and
> `FocusBar` now ask rather than act, because the survey must outlive both the view that started
> the session and the FocusBar that unmounts when it ends · **the smoke drives the whole path**
> (14 checks) and reads the rating back out of the database.
>
> `core` gained **`SurveyFields`** beside `SubjectFields`: the shape crossing IPC belongs to the
> data layer, since a preload importing presentation types would invert the layering.
>
> ### ⚠️ TWO DEFECTS THAT NO GREEN SUITE COULD SEE — both in already-reviewed code
>
> 1. **`store.saveSurvey` reported every SUCCESSFUL write as a refusal.** A `void` gateway call
>    resolves to `undefined` on success, so the plan's own `(await run(...)) !== undefined` was
>    false either way. It shipped in PR-1 and survived the C1 review **of that same file**, because
>    nothing called it yet — there was no handler behind the channel. In the product the dialog
>    would have stayed open on success and closed only on failure, exactly inverted. Fixed with
>    `runOk()`. **Found by the first test that could reach it.**
> 2. **CRITICAL, from the budget review: a refused survey could not be closed at any interaction
>    cost.** The dialog's double-click latch was never released, so Save, Skip and Escape all
>    returned on their first line while `ModalFrame`'s fixed full-window scrim covered the notice
>    bar's own Dismiss button — **the window was bricked until restart**. "Exactly 1 to dismiss"
>    held only because the harness always handed the dismissal test a *pristine* dialog: the one
>    reachable state where the budget is false was the one no test entered, and the refusal test
>    walked up to it and stopped one interaction short. **Any** rejection reaches it — an IPC
>    failure or a locked database, not just a crashed session. Fixed with a `settle` callback the
>    shell must call on both paths.
>
> **The budget review's other findings, all applied:** the budget window had **no right edge** (a
> modal raised *after* the save costs a click no assertion could see) · the left-edge test proved
> the dialog **exists**, not that it is **reachable** (cells behind a disclosure step would satisfy
> it; the jsdom limit is now recorded rather than hidden) · **`user-event`'s own `paste`/`clear`
> dispatch neither pointer nor key** — the `enterText` analogue, reachable without leaving the
> approved driver, under-reporting against a real user by the two keydowns of Ctrl+V · the window
> had **no `minHeight`**, so Save could fall below the dialog's fold behind a wheel the counter
> cannot observe.
>
> ### Probes seen red this session (each restored, re-verified green)
>
> Surface test before the channel existed · the `undefined` success check · a confirmation before
> the survey opens (left-edge test reads 2, four others fail) · a `Really skip?` step (dialog still
> mounted) · the note focus gate removed (`expected 4 to be 2`) · counter without `keydown`, and
> without `pointerdown` · a `saveSurvey` handler that validates and discards (smoke fails only
> `the survey rating was persisted`) · the permanent latch (both refusal tests fail).
>
> ### ▶ DO THIS NEXT
>
> 1. **Isaac: squash-merge [PR #10](https://github.com/eliminated/nerdv3/pull/10)** and delete the
>    branch.
> 2. **Isaac: the visual walkthrough — still owed, and now larger.** jsdom has no layout engine and
>    the smoke cannot see. Walk the seven views, a full session, the mode prompt and the survey.
>    Two budget properties are explicitly NOT assertable here and route to this walk: whether the
>    survey is *usable* the instant it opens, and whether anything is clipped.
> 3. **P31D — parity verification.** It owes the two Phase-1/2 gates that are properties of the
>    *product* and have never been earned in Electron: the **one-hour wall-clock accuracy check**
>    and the **crash-recovery kill test**. Then Phase 3.
> 4. Delete the stray empty `package-lock.json` at the repo root (deletion is permission-blocked
>    for the agent; it is untracked and harmless meanwhile).
>
> **Next-session execution:** **Hybrid** — inline by default. Both P31C review targets are now
> discharged; P31D's risk is manual verification, which cannot be delegated to a subagent at all.
> Hybrid is **eight-for-eight**: this session it found a full-window modal the user could not
> escape, in a suite whose whole purpose was to measure how many clicks that modal costs.
> ---
> ## ⏪ PREVIOUS (2026-08-09, "P31C-1 part 2 — tasks 9–14, C1 review applied" session)
>
> **State:** on **`feat/p31c-1-views`**, clean, pushed. Last commit **`dfea21d`**, nine commits on
> top of `54f7ae6` (main). **[PR #9](https://github.com/eliminated/nerdv3/pull/9) is OPEN and
> awaiting Isaac's squash-merge into `main`** — the merge itself was permission-blocked for the
> agent session, deliberately left to a human. **CI is green on both jobs** (`build` + `desktop`).
> **279 tests (32 app + 188 core + 59 ui), up from 264.** `npm test`, `npm run typecheck`,
> `npm run lint`, `npm run verify:sqlite`, `npm run verify:builds` all exit 0. **Both smokes PASS
> against the new DOM** — the product one on a throwaway `--nerdy-data-dir`.
>
> ### ⚠️ THE GROUND MOVED SINCE THE LAST HANDOFF — three facts before anything else
>
> 1. **Isaac squash-merged the mid-flight branch as PR #8 into `main`** (`54f7ae6`, 2026-08-09).
>    `main` now carries tasks 1–8; **`feat/v4-electron-rewrite` is retired as the staging branch**
>    and everything from here lands on `main`. The old handoff's "main is still at d70d6a8,
>    deliberately" is history.
> 2. **The repo moved machines: it now lives at `D:\Projects\nerdv3`**, not `C:\`. Git identity was
>    reconfigured repo-locally (eliminated / isaac.nizne@gmail.com). **No real database exists on
>    this machine at all** — `%APPDATA%\com.nerdyapp\` is absent, before and after the smokes.
> 3. A stray **empty `package-lock.json` sits untracked at the repo root** (an accidental root-level
>    npm run). Deleting it was permission-blocked; remove it by hand. `*.log` is now gitignored.
>
> ### What shipped (tasks 9–14 — P31C-1 is code-complete)
>
> The four remaining views (**Stats** with the real inline detail expansion and
> `forgetSessionDetail` on collapse · **Today** with the start card · **Settings** with real
> backup · **Schedule/Goals/Library** each entirely inside ONE `MockStamp`, enforced by a
> *rendered* honesty test) · **FocusBar** (96px tabular clock from
> `ActiveSession.restore(snapshot).elapsedMs(now)`, latched End, count from `logSelfReport`'s
> return; overlays the shell whenever `activeSession` is ready and non-null) · **the renderer is
> three lines** mounting `AppRoot` with `window.nerdy`; `App.vue` deleted · **`@nerdyapp/core`
> gained a `/rules` subpath export** (runtime values — kind constants, `SUBJECT_SOURCES` — from the
> root dragged `node:sqlite` into the browser bundle; the build FAILED until the imports moved) ·
> **the smoke rewritten**: 12 checks against the new DOM, including a font check, and a rejected
> `executeJavaScript` now fails the flow instead of hanging the app (the old flow hung exactly
> that way against the new DOM).
>
> **The font/CSP question (spec §8 risk 1) is ANSWERED, in the built app, output seen:** Chromium
> admits sibling `file://` font assets under `default-src 'self'`. All three Archivo faces report
> `status: loaded`, `document.fonts.check` passes for 400/600/800, and a permanent smoke check
> (`the Archivo faces load under the CSP`) pins it in both executables. **No CSP change, no
> inlining, no system-stack fallback.**
>
> ### ⚠️ THE C1 REVIEW RAN (per plan task 14 step 5) — the counter held; three findings applied
>
> The generation counter survived every ordering the reviewer tried. What it found instead:
> 1. **IMPORTANT — every invalidation blanked its views.** `run()` flipped a ready resource to
>    `loading` for the whole reload, so **FocusBar unmounted mid-session on every pause/resume**
>    (AppShell gates the overlay on `ready`) and the visible self-report count reset. Fixed:
>    revalidation keeps the last good value. Probed red.
> 2. **IMPORTANT — the invalidation-map tests could not see WHEN the reload ran.** Moving
>    `invalidate()` before `await work()` passed the entire suite while views settled on pre-write
>    data. `createSubject`/`updateSubject` now assert post-mutation CONTENT (the rename must reach
>    the history rows); the sabotage now fails three tests. Probed red.
> 3. **MINOR — `invalidate()` was a no-op on a resource whose only load errored**; a mounted view
>    sat on a stale error after a mutation fixed the world. Now retries, bounded by mutations.
>    Probed red — and the probe had to bypass `ensure()`, whose stale-flag retry masked it.
>
> ### Other findings this session
>
> - **core's write-confinement guard fired on `StatsView.vue`** — the table name inside
>    `v-for="… in ….interruptions"`, a quoted template attribute, reads to the literal scan as a
>    reach. Fix: property access moved to a script computed; **the guard untouched** (fourth
>    consecutive guard-fires-on-its-consumers'-text case; still designed behaviour).
> - **The plan's "pick the last `<select>` option" smoke step started a SEEDED subject** — the test
>    build's fixture binding seeds examples, so "last" was the oldest seed and the flow failed to
>    find its own name in history. The smoke now selects by label. (The plan snippet assumed an
>    empty list; the product build's fresh throwaway DB masked it there.)
> - FocusBar timer and latch probes seen red (counter-style elapsed; `:disabled` removed).
>
> ### ▶ DO THIS NEXT
>
> 1. **Isaac: squash-merge [PR #9](https://github.com/eliminated/nerdv3/pull/9)** (CI already
>    green) and delete the branch.
> 2. **Isaac: the visual walkthrough is OWED** — jsdom has no layout engine and the smoke cannot
>    see; spec §8 risk 3 keeps the how-it-looks check manual. Launch `nerdyapp-test` and walk the
>    seven views + a full session.
> 3. **PR-2 (tasks 15–19)** on `feat/p31c-2-session-flow` **off `main`** (not off the retired
>    integration branch): `saveSurvey` (allowlist 13 → 14, surface test edited FIRST and seen red) ·
>    the interaction counter **and its probe, whose two zero-assertions are the whole point** · the
>    survey dialog · the mode prompt · the eight budget tests · the smoke extension · **the
>    dedicated survey-interaction-budget review before PR-2 merges**.
> 4. Then **P31D** (parity verification), which still owes the one-hour wall-clock accuracy check
>    and the crash-recovery kill test against the real build.
>
> **Next-session execution:** **Hybrid** — inline by default; the one remaining dedicated review
> target is the survey interaction budget (C1's is done). Isaac's standing choice. Hybrid is now
> seven-for-seven: this session it caught a mid-session FocusBar unmount and an
> invalidation-ordering hole no green test suite could see.
> ---
> ## ⏪ PREVIOUS (2026-07-29, "P31C-1 — the `ui` package, decision C1" session)
>
> **State:** on **`feat/p31c-1-ui-shell`**, clean, **not pushed and NOT merged**. Last commit
> **`d89aa79`**, ten commits on top of `366b3c0`. The base branch `feat/v4-electron-rewrite` is
> unchanged; `main` is still at `d70d6a8`, deliberately.
> **264 tests (32 app + 188 core + 44 ui), up from 207.** `npm test`, `npm run typecheck` and
> `npm run lint` all exit 0.
>
> **⚠️ THIS SLICE IS MID-FLIGHT: 8 of 19 tasks done.** The plan
> (`docs/superpowers/plans/2026-07-28-p31c-ui-package.md`) is the task list and it is authoritative —
> **resume at Task 9.** Everything below describes a branch that is half-built on purpose, not a
> finished slice.
>
> ### ⚠️ NAMING CHANGED — Isaac, 2026-07-28, and it is binding
>
> **The `V3-x` slice scheme is retired. Use the plan id.** This slice is **P31C**; the next is
> **P31D**. The deferred reactivity decision the previous handoff invented as **`V3-1` does not
> exist** — it is **decision C1**, matching P31B's B2/B4/B6/B7. Merged commit subjects
> (`slice V3-A`, `slice V3-B`) and the branch name `feat/v4-electron-rewrite` are published history
> and are left alone. **NAME-SWEEP DONE (P31C-2, plan task 19): the prose of the older blocks below
> now reads P31C / P31D / C1 throughout, so the binding names are the searchable ones. Only commit
> subjects and the branch name still carry the retired spelling.**
>
> ### What shipped (tasks 1–8, all committed)
>
> `desktop/packages/ui` — a real workspace package holding every Vue component and the renderer's
> read state. It imports Vue and `@nerdyapp/core` **types** only, and receives a `Gateway` that the
> preload object satisfies structurally, so the same UI runs against SQLite, against the in-memory
> fixtures, and in a component test without knowing which. Shipped: the Modernist theme with bundled
> Archivo · `MockStamp` · the example-data module · `AppRoot` + the sidebar shell with a notice bar ·
> **decision C1** · `core` validators for colour/source/sourceName/note · the allowlist **10 → 13** ·
> the **Subjects view with full CRUD**. Spec: `docs/superpowers/specs/2026-07-28-p31c-ui-package-design.md`.
>
> **Decision C1 — reactivity, ANSWERED** (`packages/ui/src/data/{resource,store}.ts`). Five named
> resources (`subjects`, `archivedSubjects`, `history`, `activeSession`, keyed `sessionDetail(id)`),
> each individually invalidatable, driven by an invalidation map that is **data** and is tested per
> mutation by counting the reads the gateway actually receives. **No new IPC shape**: every mutation
> today is renderer-initiated, so a push channel would ship with no producer — Phase 3's focus-loss
> writes are one call site into the same `invalidate()`, which is what makes this not a one-way door.
> The generation counter is the load-bearing part; **both orderings are tested, and removing the
> check breaks ONLY the mirror one.**
>
> **27 probes seen red**, every restore verified byte-identical.
>
> ### ⚠️ FIVE FINDINGS — none of these came from reading the code
>
> 1. **TWO OF MY TESTS COULD NOT FAIL.** "Start reports which subject" and "edit writes to the edited
>    row" both stayed **green** against a `SubjectsView` deliberately rewired to always act on row
>    zero. Cause: both subjects were created on the same fixed clock, so `created_at DESC, id DESC`
>    fell through to a UUID tie-break and the target *sometimes was* row zero. Fixed by advancing the
>    clock per subject, creating the target BEFORE the decoy, and making each test **assert its own
>    precondition** (`expect(which).not.toBe(0)`). Same class as V3-B's "two events of the same kind,
>    so the tie-break was invisible".
> 2. **`.vue` files were never linted at all.** `eslint.config.js` scoped the type-aware block to
>    `files: ['**/*.ts']`. Probed both ways: a floating promise inside `<script setup>` is reported
>    with the new `vue-eslint-parser` block and silently ignored without it.
> 3. **A measured binding divergence.** The same refusal arrives as a raw `ValidationError` (`.name`)
>    from `core` but as an `IpcError` (`.kind`) after structured clone. Reading only `kind` would have
>    made every test see `'Error'` while production saw `'ValidationError'` — a view branching on
>    `kind` written against the wrong string. `describeError` reads both; a test asserts the two
>    shapes produce identical output.
> 4. **`subjects.update` validated only the name** (pre-existing), so validation a subject passed at
>    creation could be undone by editing it. All four fields now validated in both bindings.
> 5. **The colour guard caught a layering slip** — the marker palette inlined in `SubjectDialog.vue`.
>    It moved to `theme/palette.ts`, the exemption widened from one file to the theme layer, and a
>    **second guard covers `.ts`** so the wider exemption could not quietly become a hole.
>
> **The pattern to expect, now three-for-three:** every source-scanning guard in this repo fires on
> its own documentation. `ui/src/index.ts`, `app/src/shared/ipc.ts` and `MockStamp.vue` each tripped a
> guard by *describing* what the guard forbids. That is designed behaviour — comment-stripping was
> tried in V3-A and failed **unsafely** — so the fix is always to reword the comment, never the guard.
>
> ### ⚠️ HONEST STATUS — what is NOT verified
>
> - **The Electron app has not been built or launched this session.** The renderer still mounts the
>   old unstyled `App.vue`; the `ui` package is **not wired in** until Task 13. `App.vue` was patched
>   to keep compiling against the widened allowlist and nothing more.
> - **Neither smoke has been run since the allowlist widened (Task 5).** `npm run smoke` and
>   `npm run smoke:test` are owed and are part of Task 14.
> - **The font/CSP risk is unresolved and untested** (spec §8 risk 1, Task 13 step 3): the window
>   loads via `loadFile`, so the origin is `file://` and `default-src 'self'` governs `font-src`.
>   Whether Chromium admits a sibling `file://` font asset **must be checked in the built app with
>   output seen** — the plan gives an ordered fallback ending in "drop to the system stack and record
>   it as a deviation rather than claim the Modernist type".
> - **9 high-severity npm advisories**, all dev-only transitives (`brace-expansion` under eslint's
>   `minimatch`; `js-beautify` under `@vue/test-utils`). Nothing reaches the shipped bundle; the fix
>   is a breaking eslint 10 upgrade, deliberately not done mid-slice.
>
> ### ▶ DO THIS NEXT — resume P31C-1 at **Task 9**
>
> Work the plan in order; it carries the real code for each step.
> **Tasks 9–12** — `StatsView` (real history + the inline detail expansion, `forgetSessionDetail` on
> collapse) · `TodayView` + `SettingsView` (real backup) · the three fully-stamped views
> (Schedule/Goals/Library) · `FocusBar` (the 96px tabular timer, **elapsed from
> `ActiveSession.restore(snapshot).elapsedMs(now)` — a clock, never a counter**, and a latched End).
> **Task 13** — wire the renderer to `AppRoot`, delete `App.vue`, **and do the font/CSP check in the
> built app**. **Task 14** — rewrite the smoke against the new DOM, then open PR-1 and **dispatch the
> C1 review**.
> Then **PR-2 (tasks 15–19)** on `feat/p31c-2-session-flow`: `saveSurvey` (allowlist 13 → 14) · the
> interaction counter **and its probe, whose two zero-assertions are the whole point** · the survey
> dialog · the mode prompt · the eight budget tests · the smoke extension and the budget review.
> **Do not re-litigate** the seven carried-over invariants in V3 spec §4.
>
> **Next-session execution (chosen this handoff, 2026-07-29):**
> - **Mode: Hybrid** — inline by default, with a dedicated independent review on **exactly two
>   targets**: **decision C1** (before PR-1 merges) and **the survey interaction budget** (before PR-2
>   merges). Isaac's standing choice, confirmed again. No per-role subagent model table applies.
> - Hybrid has now caught a real defect in **six** consecutive slices; this session it found two tests
>   that could not fail.
> ---
> ## ⏪ PREVIOUS (2026-07-27, "V3-B — Electron shell, IPC, two executables" session)
>
> **State:** on **`feat/v4-electron-rewrite`** (the integration branch), clean, in sync with
> `origin`. Last commit **`faad665`** — PR #7 squash-merged, branch `feat/v3b-electron-shell`
> deleted — on top of `aa8ac73`. **`main` is still at `d70d6a8`, deliberately.**
> **207 tests (178 core + 29 app); CI green on both jobs.**
>
> **THE APP RUNS.** `nerdyapp.js` opens a window, creates a subject, runs a real session with
> pause/resume, records a distraction, ends it, shows history, and the data survives a restart —
> masterplan L3 satisfied. Unstyled: the Modernist theme and the six other views are P31C's.
>
> **The gating question is answered: `node:sqlite` WORKS in Electron 43.2.0** (Node 24.18.0, SQLite
> 3.53.1, no `--experimental-sqlite`). `better-sqlite3` is not needed and `driver.ts` never changed.
> Ten capability checks live on as `npm run verify:sqlite`, in CI — the failure mode is **silent**,
> since `core` would keep passing under plain Node while the shipped app could not open a database.
>
> **Shipped:** electron-vite + Vue 3 shell with `contextIsolation`/`sandbox` on and navigation
> locked to its own document · a hand-enumerated **10-operation preload allowlist** pinned in three
> places that must agree · `SessionController` as the single owner of live session state · the two
> executables (`nerdyapp.js` real SQLite on a **fresh** database, `nerdyapp-test.js` in-memory
> fixtures opening no file) · **one contract suite run against BOTH bindings** · backup via
> `VACUUM INTO` · CI that builds both executables and runs both smoke flows.
>
> **29 probes seen red this slice.** The smoke drives the real UI in eleven steps and is itself
> probed: removing the navigation hardening, or making the Distracted button silently record
> nothing, each fails it.
>
> **⚠️ TWO INDEPENDENT REVIEWS FOUND FOUR CRITICALS. Read these — three are the kind that only
> surface when someone inspects the artefact instead of the source.**
> 1. **A VERIFIED EXPLOIT.** There was no `will-navigate` restriction, so one line of injected
>    script (`location.href='http://evil/'`) carried the preload bridge to an attacker-controlled
>    origin — where the meta CSP does **not** apply, because it died with the local document. The
>    reviewer ran it inside the real built app and read the whole study history from a remote page.
>    Closed with `will-navigate` + `setWindowOpenHandler` + `will-attach-webview` denial, a hardened
>    CSP, and an `app.isPackaged` gate on `ELECTRON_RENDERER_URL`. **`window.open` was verified NOT
>    to inherit the bridge** — the folklore answer would have missed the real vector.
> 2. **`npm run smoke` wrote to the REAL database, and had already done so** — 11 junk subjects, 11
>    sessions, 22 interruptions, with no UI to delete them. The smoke drives a *real* session and
>    nothing pointed it elsewhere. **Every isolation guard in the slice inspected CODE; none asked
>    which database the binary was aimed at.** Fixed with an explicit `--nerdy-data-dir` flag
>    (named to avoid Electron's reserved `--user-data-dir`) and a throwaway directory per run. The
>    polluted file was removed and left to recreate; the Flutter-era database was never touched.
> 3. **A second instance closed the live session as `crashed`.** Recovery runs at open and cannot
>    tell running from crashed, so double-clicking the icon mid-session ended it at its last pause
>    watermark — and a crashed session can never be surveyed, so 90 minutes of study became
>    permanently unratable while the first window kept ticking. `requestSingleInstanceLock` added.
> 4. **A failed backup destroyed the previous good backup.** It deleted the target before vacuuming,
>    so a full disk left the user with an error and *no* backup — in the one feature whose stated
>    purpose is not losing data. Now vacuums to a sibling and renames over; the failure path had no
>    test at all and has two now.
>
> **Fixture divergence, measured:** the fixture accepted an unknown `subjectId` and a duplicate
> session id, and constraint refusals arrived as a bare `Error` from SQLite but `DomainStateError`
> from the fixture — which crosses IPC as `kind`, so a renderer branch written while debugging on
> the test build fell through silently in production. Errors are now translated at the data layer.
>
> **THREE OF MY TESTS COULD NOT FAIL.** Worst: *"main registers a handler for exactly the
> allowlisted channels"* compared `CHANNELS` to a list derived from `CHANNELS`, so deleting a
> handler left it green. Also: *"self reports are counted per session"* had one session in scope;
> *"ordered by time then by id"* used two events of the same kind so the tie-break was invisible;
> the immutability contract could not observe `updatePausedDuration` at all (`HistoryEntry` gained
> `pausedDurationS` so it can); the privacy guard keyed on `Function.length`, which a rest-parameter
> refactor defeats; and the paths nesting test stripped a literal backslash, making it vacuous off
> Windows.
>
> **▶ DO THIS NEXT — P31C: the `ui` package, the Modernist theme, and the seven views.**
> 1. Port `app-flutter/lib/core/theme/modernist.dart` and the seven views from
>    `app-flutter/lib/features/*/presentation/`. Tokens in V3 spec §4.7 and the design bundle.
> 2. **Decision C1 — reactivity.** The renderer currently re-queries after every mutation. Design
>    the real answer now that there are views to serve.
> 3. The survey dialog and its ≤2-interaction budget, counted **mechanically** from real events.
> 4. Widening the preload allowlist is deliberate: `saveSurvey` and the rest must be added to
>    `shared/ipc.ts`, a main handler, the preload object AND the surface test together.
> **Do not re-litigate** the seven carried-over invariants in V3 spec §4.
>
> **Next-session execution (chosen this handoff, 2026-07-27):**
> - **Mode: Hybrid** — inline by default, with a **dedicated independent review pass on the risky
>   pieces only**. Isaac's standing choice, confirmed again for P31C. No per-role subagent model
>   table applies.
> - **P31C's review targets** (name them when dispatching, don't review the whole slice):
>   1. **The survey interaction budget.** Phase 2's exit criterion is ≤2 interactions for the common
>      path and 1 to dismiss, counted **mechanically from real events** — the Flutter build proved
>      `enterText` dispatches neither a pointer nor a key event, so a hand-counted or
>      wrong-mechanism counter is worthless. This is the one P31C deliverable with a numeric gate.
>   2. **Decision C1, reactivity.** It touches every view at once, and getting it wrong is a
>      rewrite rather than a fix.
> - **Why not full subagent-driven:** V2 was abandoned partly over exactly that — ~4 agent
>   round-trips per task meant a ten-task phase implied ~7 hours with little visible progress
>   (masterplan §1a). Hybrid has caught a real defect in every slice it has run on, five for five.
>
> **⚠️ THE LESSON THIS SLICE ADDS, carried at the top of the gotchas: every guard in V3-B inspected
> SOURCE, and the two worst findings — a live navigation exploit and a smoke run that had been
> writing junk into the real database for hours — were invisible to all of them. Both needed
> someone to run the built artefact and look at the file on disk. Ask what the thing DOES, not only
> what the code says.**
> ---
> ## ⏪ PREVIOUS (2026-07-27, "V3-A — core in TypeScript" session)
>
> **State:** on **`feat/v4-electron-rewrite`** (the integration branch), clean, in sync with
> `origin`. Last commit **`e402baa`** — PR #6 squash-merged, branch `feat/v3a-core-typescript`
> deleted — on top of `b1a1d85`. **`main` is still at `d70d6a8`, deliberately:** it must not
> receive a half-ported app, so V3-B/C/D land on this branch and it merges to `main` once the
> rewrite is runnable. **107 tests green; CI green on both jobs (`build` + `desktop`).**
>
> **⚠️ Manual verification is NOT discharged by any of this.** The one-hour wall-clock accuracy
> check and the crash-recovery kill test are properties of the *product* and are owed against a
> real Electron build (P31D). Nothing in V3-A touches them.
>
> **⚠️ NAMING CORRECTED THIS SESSION.** The previous session labelled the Electron rewrite "V4".
> Isaac overturned that: the masterplan, the four design documents, the frozen schema v1 and the
> whole phase sequence carry across untouched, and the stack-change spec itself calls the result
> "a port of proven logic, not a redesign". A stack change inside a surviving plan is **not** a
> from-scratch restart, so **this is still build iteration V3** and `CLAUDE.md`'s "Currently V3" is
> now correct rather than stale. **Three numbers, deliberately distinct** (extends `CLAUDE.md`'s
> two): build iteration **`V3`** · release version **`v0.*.*`** · plan id
> **`P<iteration><plan><slice>`**, so this slice's plan is **P31A**. Rewrite slices are
> **V3-A … P31D**. The branch name `feat/v4-electron-rewrite` and the commit subjects of `b4cd16e`,
> `a695f8d`, `b63d016`, `b1a1d85` still say V4 — published history, left alone; the branch dies at
> merge.
>
> **V3-A — `core` in TypeScript: DONE & merged (PR #6).** Shipped: npm workspace under `desktop/`
> (TS strict + `NodeNext`, vitest, ESLint type-checked with `no-floating-promises`); `SqliteDriver`
> over `node:sqlite` with a SAVEPOINT-based `Database`; `schema.sql` applied verbatim on open;
> `ensureLocalUser`; the `ActiveSession` timing state machine; all four repositories behind the
> port interfaces of V3 spec §5; `loadSessionDetail`; the privacy write-confinement guard; a
> second CI job on `windows-latest` with Node pinned `25.7.0`.
>
> **Nineteen guards probed RED before being trusted**, each asserting its edit actually applied and
> each file verified byte-identical afterwards (outputs tabulated in PR #6). Notable: the schema
> freeze replacement catches an added **table**, which the retired drift verifier at its defaults
> (`validateDropped: false`) did not.
>
> **A defect found while writing the tests:** every repository method declared `Promise<void>` but
> **threw synchronously** — sync bodies with a `Promise.resolve()` tail — so `Promise.all([...])`
> or a bare `.catch()` would have got an uncaught exception instead of a rejection. Same
> async-hazard family as the duplicate-pause bug. All four are genuinely `async` now, pinned by a
> named test in two files.
>
> **The independent review pass found the privacy commitment was NOT actually enforced.** Five
> bypasses were demonstrated *green* against a guard that had already been probed four times; all
> five are now caught. In order of how likely they were to be hit by accident:
> 1. **`kind` was a shape check, not a vocabulary.** `/^[a-z_]+$/` accepts `app_switch_chrome`,
>    `discord`, `whatsapp` — nearly every app name slugs into it. The realistic failure was never
>    malice: it is Phase 3's window watcher writing `` `app_switch_${slug(appName)}` ``, the most
>    natural line of code someone will write, with every identity-shaped guard green. **`kind` is
>    now a CLOSED SET** of the seven documented kinds.
> 2. **Comment stripping hid real code from the scan** — a string containing `//` or `/*` erased a
>    following `INSERT`. It failed *unsafely*. Stripping removed.
> 3. **The reader exemption was an unconditional `continue`**, so the declared reader could INSERT.
> 4. **The owner check was a one-word grep**, which a positional `INSERT INTO interruptions VALUES
>    (?×11)` walks past — the 11th column IS the free-text one.
> 5. **Only `<pkg>/src` was walked**, while Electron scaffolds put main/preload at
>    `packages/app/electron/main.ts` — outside `src/`, and exactly where the window name lives.
>
> Also from the review: **`transaction()` silently lost atomicity for any async callback** (RELEASE
> fires while the body is in flight, so a later throw never rolls back — and the Dart original is
> literally `transaction(() async {…})`, so V3-B's natural port is the broken shape); **
> `ActiveSession` immutability was not real** (`readonly` blocks reassigning a field, not mutating
> the `Date` it points at); and a mutation harness found `elapsedMs` **sub-second precision was
> asserted nowhere** — every assertion used whole minutes, while `elapsedMs` is what becomes
> `actual_duration_s`. `schema.test.ts` now also asserts schema v1 declares **no triggers and no
> views**: a trigger can write a table from inside the database, and a view lets a reader select
> the data without ever naming it.
>
> **Two deliberate deviations from the Dart original, recorded not absorbed:** negative durations
> clamp in `end()`/`resume()`/`totalPausedMs()` (Dart clamped only the crash path, so `logPause`
> and the session writer disagreed about one pause); and a `Clock` is injected into every
> repository, which makes the `updated_at` watermark assertable.
>
> **One CI failure, and the verification habit that caused it — the more durable lesson.** After
> the review fixes, CI's `desktop` job failed while reporting **107 tests passed**: refusing an
> async transaction callback abandoned a promise that then rejected with nothing listening, and
> vitest exits non-zero on an unhandled rejection. It had already been failing locally. My check
> was `npx vitest run … | grep -E "Tests "`, which hid the `Errors 1 error` line **and** replaced
> vitest's exit code with grep's. Fixed by neutralising the orphan before throwing; re-verified by
> capturing the real exit code at every step. **Never pipe a test run through a filter to decide
> whether it passed.**
>
> **▶ DO THIS NEXT — V3-B: the Electron shell, IPC, and the two builds.**
> 1. **Verify first whether Electron's bundled Node exposes `node:sqlite`.** Still unverified. If
>    not, `better-sqlite3` is the fallback and **only `src/db/driver.ts` changes** — that is what
>    the narrow driver interface bought.
> 2. Main / preload / renderer; `nerdyapp.exe` binds SQLite on a **fresh** database,
>    `nerdyapp-test.exe` binds in-memory fixtures and opens **no** database.
> 3. `openDatabase({ schemaSql })` exists as the seam for getting `schema.sql` into a bundle —
>    `core` has `noEmit` and reads it via `import.meta.url`, which a bundler will not carry.
> 4. Port `backup.dart` (`VACUUM INTO`) once the save dialog exists.
> **Do not re-litigate** the seven carried-over invariants in V3 spec §4.
>
> **Next-session execution:** **Hybrid** — inline by default, dedicated independent review on
> correctness-critical work. It has now paid for itself four times; this session it caught a
> privacy guarantee that was not actually holding, which four rounds of my own red-probing had
> missed. **The lesson to carry: probing a guard red proves it catches the failure you thought of.
> It says nothing about the failure you didn't.**
> ---
> ## ⏪ PREVIOUS (2026-07-27, "V3 pivot — Electron rewrite begins" session)
>
> **State:** branch **`feat/v4-electron-rewrite`** (pushed), one file uncommitted
> (`docs/superpowers/specs/2026-07-27-v3-desktop-stack-change.md` — the fresh-database decision;
> commit it first). Last commit `b63d016` on top of `a695f8d`, `b4cd16e`, `d70d6a8`. `main` is at
> `d70d6a8` with **Phases 0–2 complete in Flutter and all five PRs merged**.
>
> **⚠️ THE BIG CHANGE: the desktop app is being rewritten in Electron + Vue 3 + TypeScript.** Isaac
> decided this on 2026-07-27, superseding masterplan §3 **locked decision 1** (Flutter). Read
> `docs/superpowers/specs/2026-07-27-v3-desktop-stack-change.md` before touching anything — it is the
> governing document for this iteration and records the decisions, the layout, and what must be
> carried across verbatim. Summary of his choices:
> - **Stack:** a web stack chosen for an "advanced / premium-ish" feel; the concrete pick was
>   delegated to me → **Electron + Vue 3 + TypeScript**. (Tauri is the better engineering answer on
>   paper — 5 MB exe, direct Win32, and Tauri v2 does Android — but it puts **Rust** into an iteration
>   already abandoned twice. Recorded as the migration target if size/native depth ever dominate.)
> - **Two genuinely different executables:** `nerdyapp.exe` = the product, database-backed, with
>   minimal well-handled errors ("stable release"); `nerdyapp-test.exe` = **no database at all**,
>   runs on example data, verbose errors, for walking and debugging the UX without touching real
>   study history. The seam: `core` exposes repository *interfaces*; the product binds SQLite, the
>   test build binds in-memory fixtures. Same `ui` package either way.
> - **Fresh database.** The Electron build does not open the existing Flutter-era `nerdyapp.db`
>   (it holds 1 subject, 2 sessions — nothing worth migrating). The old file stays on disk
>   untouched. *(Wording repaired after the V4→V3 relabel, which had left this sentence saying
>   "V3 does not open the V3 file".)*
> - **Flutter is retired, not deleted** → moved intact to **`app-flutter/`**, reference only. Its
>   tests are the behavioural specification the port must reproduce.
> - **Full rewrite in one pass** (Isaac chose this after the V1-failure risk was stated) and **the
>   Modernist design persists**.
>
> **What actually shipped this session (4 commits, nothing merged to `main`):**
> `b4cd16e` the V3 decision record + **`desktop/packages/core/src/db/schema.sql`** — frozen schema v1
> transcribed **byte-faithfully from the live database** via `sqlite_master`, not re-derived, so it is
> ground truth; `a695f8d` the `app/` → `app-flutter/` move with `.gitignore` paths followed;
> `b63d016` CI repointed at `app-flutter` so the reference suite stays green during the port.
> Directory skeleton created: `desktop/packages/{core,ui,app,lab}` (`lab` is now vestigial — the
> second app is `test`, not a lab; rename or drop it).
>
> **Two findings worth keeping:**
> 1. **Node 25 ships SQLite built in** (`node:sqlite`) and reads the existing `nerdyapp.db` fine — no
>    native module, no MSVC step. **Unverified for Electron**: Electron bundles its own Node, so
>    confirm `node:sqlite` exists in the target Electron version before relying on it; `better-sqlite3`
>    is the fallback (VS 2022 with the C++ workload is installed).
> 2. **Toolchain present:** Node v25.7.0, npm 11.10.1, git 2.52.0, VS Community 2022.
>
> **Verification correction (important, don't re-record it wrong):** "all tests pass" this session
> meant the **automated** Flutter suite (81 green, run twice). The **manual** walkthroughs were NOT
> run — proven by the live DB holding zero `session_surveys` and zero `interruptions` rows. The
> obligation transfers to V3: the one-hour wall-clock accuracy check and the crash-recovery kill test
> are properties of the *product* and must be earned again in Electron before claiming Phase 1/2
> parity.
>
> **▶ DO THIS NEXT — port `core` first (Isaac's choice), before any UI.**
> 1. Commit the pending spec edit; scaffold the npm workspace under `desktop/` (workspaces, TS strict,
>    vitest).
> 2. **Port the correctness-critical logic to TypeScript in `desktop/packages/core`:** the
>    `ActiveSession` timing state machine (`app-flutter/lib/features/session/domain/active_session.dart`)
>    and the four repositories (subjects, sessions, surveys, interruptions) against `schema.sql`, with
>    a vitest suite mirroring `app-flutter/test/` — that suite is the spec, and it already encodes two
>    bugs found the hard way (§4 of the V3 spec lists all seven invariants that must survive the port).
> 3. Only then the Electron shell, the `ui` package, and the seven views.
> **Do not re-litigate** the seven carried-over invariants in V3 spec §4 (schema, timer laws, post-end
> immutability, one-row-per-pause with state cleared before the await, survey rules, the privacy line,
> the Modernist design). They were designed, reviewed and verified; the port reproduces them.
>
> **Next-session execution (chosen this handoff):**
> - **Mode: Hybrid** — inline by default, with a **dedicated independent review pass on the
>   correctness-critical pieces only**: the timer state machine, the repositories, and the privacy
>   guard. This is Isaac's standing preference and it has now paid for itself three times (the
>   design pass and the post-implementation review each caught a real duplicate-row bug the tests
>   missed; a third pass caught three assertions that could not fail).
> - No per-role subagent model table needed for hybrid mode.
> ---
> ## ⏪ PREVIOUS (2026-07-26, "Phase 2 — the signal" session)
>
> **State:** `main`, clean, in sync with `origin`. Last commit `fb9da40` ("feat: phase 2 - the
> signal (survey persistence + interruption log) (#5)", squash merge) on top of `3df3bad` (UI
> shell). CI green on branch and on main. **81 tests.** Schema still frozen at v1.
>
> **Phase 2 — the signal: CODE DONE & merged (`fb9da40`). The phase is NOT declared done — its
> manual verification is unrun (see DO THIS NEXT).** Shipped: `SurveyRepository` (insert-only, with
> a transaction-scoped guard refusing anything but a normally-ended session — a crashed session's
> rating would otherwise drag a qualified day below Phase 5's 3.0 threshold); `InterruptionRepository`
> — the *only* writer of that table, whose API cannot express app identity (no `detail` parameter,
> and `kind` validated as a bare token); one append-only `manual_pause` row per **completed** pause
> (never insert-then-update, which would break the union-dedup sync strategy); a one-tap
> `self_reported` distraction button with a live in-session count; survey wired through the dialog
> (keyboard operable: digits 1–5, Enter, Escape, gated so a digit typed in the note can't overwrite
> the rating); each Stats history row expands in place to its real survey + interruption log.
> **Deferrals given owners in writing:** `idle_timeout` → Phase 3 (`N` still open), 90-day purge →
> Phase 8, session-detail screen + survey backfill → Phase 5 (new deferred decision **D5**). The two
> contradictory blockquotes in data-model §5.1/§5.2 (neutral-3.0, grace tokens) are deleted in favour
> of locked decision 5. Spec: `docs/superpowers/specs/2026-07-26-phase-2-signal-design.md` (§7a is
> the review table). Plan: `docs/superpowers/plans/2026-07-26-phase-2-signal.md`.
>
> **⚠️ VERIFICATION STATUS — corrected 2026-07-27 after checking the database.** The **automated**
> suite is verified: 81 tests green, run twice by Isaac at the keyboard. The **manual** walkthroughs
> are NOT evidenced and remain owed: the live database holds only two sessions, both from the
> 2026-07-26 shell testing, both `mode='plain'`, with **zero `session_surveys` and zero
> `interruptions` rows** — so Phase 2's survey/distraction/Stats walkthrough did not run against it,
> and no crash-recovery kill test happened on 07-27 either. An earlier revision of this block
> recorded all three as passed on the strength of an ambiguous "all tests pass"; that was wrong and
> is retracted here.
>
> **How much this still matters, given the V3 rewrite:** less than it did. The Flutter app is now
> reference-only, so re-running a retired app's checklist buys little. What carries forward is the
> **automated** suite as the behavioural specification the rewrite must reproduce — and the
> obligation itself transfers: the one-hour wall-clock accuracy check and the crash-recovery kill
> test are properties of the *product*, so they must be run against the Electron build before V3 can
> claim Phase 1/2 parity.
>
> **Launch gotcha that cost a debugging round:** the Release exe is at
> `app\build\windows\x64\runner\Release\nerdyapp.exe`, and **cmd.exe rejects a leading `&`**
> (`& was unexpected at this time.`) — that is PowerShell's call operator, and it aborts the whole
> line, so the app appears not to launch. In cmd use the quoted path alone, or `start "" "<path>"`.
> The live database is `%APPDATA%\com.nerdyapp\nerdyapp\nerdyapp.db`.
>
> Then **Phase 3 — Focused mode (Tier 1)**, which opens with a one-day spike on whether Focus Assist
> can be enabled programmatically at all (masterplan R1). Phase 3 inherits: `idle_timeout` with `N`
> still unfixed, deferred decision D2 (the ~10s interruption threshold, to be settled from the real
> distribution this slice now collects), and `app_switch`/`exit_attempt` writes — which will be the
> first code that legitimately needs `detail`, and must therefore widen the signature inside
> `interruption_repository.dart` deliberately, in front of the privacy test.
>
> **Process notes — the two agent passes paid for themselves twice.** A 10-agent design pass ran
> *before* implementation (4 research lenses → 3 competing designs → 3 judges) and caught a
> duplicate-row bug plus two factually false failure-mode claims in the winning design **at plan
> time**. A 24-agent adversarial review ran *after* implementation: 15 findings survived
> verification, 5 refuted — and it found a second, subtler instance of the same bug class that my own
> tests missed (`end()` cleared controller state only *after* awaiting the log, so End-then-Resume
> and End-then-End each double-logged one pause). It also found that double-tapping **End session**
> could unwind the shell and lose the survey, that identity could be smuggled through `kind`, that
> the privacy scan was bypassable four ways (drift managers, companions, batches, raw SQL), and that
> three assertions could not fail. Every fix was probed red. **Lesson to carry: tracing async
> orderings by hand is not proof — write the mirror-ordering test.**
> ---
> ## ⏪ PREVIOUS (2026-07-26, "Modernist UI shell" session)
>
> **State:** `main`, clean, in sync with `origin`. Last commit `3df3bad` ("feat: Modernist UI
> shell - walkable UX with stamped mocks (#4)", squash merge) on top of `a42b180` (phase-1
> remainder, merged earlier this same day — see PREVIOUS). CI green on branch and on main.
>
> **UI shell slice: DONE & merged (`3df3bad`).** Isaac supplied a proposed desktop design
> (`NerdyApp Study Companion Design.zip`, committed at repo root — the visual reference). After a
> brainstorm, five scope decisions were taken with him (recorded in
> `docs/superpowers/specs/2026-07-26-ui-shell-design.md`): (1) full shell now, unbuilt views as
> **clearly stamped mocks**; (2) gamification (XP/levels/badges) mocked, decision deferred (U1);
> (3) locked-out features (cloud sync, Ultra hard-lock) shown but stamped "planned" with honest
> Tier-1 copy; (4) the post-session survey — absent from the proposed design, a defect — designed
> IN (renders now, stamped "records in Phase 2"); (5) the shell **is** the app UI (no prototype
> branch). Shipped: Modernist theme (`core/theme/modernist.dart`, bundled Archivo OFL fonts, zero
> radius, accent #EC3013); collapsible sidebar shell (`core/shell/app_shell.dart`) with seven
> views; session flow re-dressed — mode prompt (Normal/Focus real and **recorded in
> `sessions.mode`**; Ultra visible but disabled) → focus-bar screen → survey dialog; subjects as
> card grid + archived table with Restore; history now lives in Stats; backup now lives in
> Settings. Old screens deleted. **Mock rule:** all placeholder content in
> `core/mock/mock_data.dart`, always rendered inside `MockStamp` — grep its imports for the mock
> inventory. **Zero schema changes; timer arithmetic untouched** (one additive change: `mode`
> threads ActiveSession → repository → controller, TDD'd). **Verified:** analyze clean, 48 tests
> green, Windows release build succeeds, CI green on main.
>
> **▶ DO THIS NEXT — Isaac's manual checks, then Phase 2:**
> 1. **UX walkthrough (spec §8):** walk all seven views + sidebar collapse; run a real Focus
>    session end-to-end (Today → Start → Focus → pause/resume → End → survey → Skip → appears in
>    Stats); subjects create/edit/archive/Restore/delete; Settings backup. Every mock region must
>    visibly carry a stamp. UX verdicts feed follow-up slices.
> 2. **Still owed — Phase 1 manual exit criteria** (see PREVIOUS block): crash-recovery kill test
>    (pause first; unpaused kill shows ~0 by design) and the one-hour wall-clock accuracy check.
> 3. **Phase 2 — the signal:** wire `SurveyDialog` to persistence (`session_surveys` exists in
>    v1), interruption log (`manual_pause` / `idle_timeout` / self-reported button), interruptions
>    in session detail. The survey UX is already built and tested — Phase 2 adds the writes, the
>    ≤2-interaction widget test, and the "detail never records app identity" test.
>
> **New deferred decisions recorded in the spec §9:** U1 gamification · U2 `subjects.code`/
> `weekly_target` columns · U3 planned-session entity (Schedule view) · U4 custom window chrome
> (`window_manager`, Phase 3) · U5 cloud UI · U6 Ultra tiering · U7 library · U8 "measured vs
> self-reported" copy stance (survey wins).
>
> **Process notes:** brainstorm → spec → plan → inline execution (hybrid; no dedicated review —
> presentation-layer slice, the one data change TDD'd). Gotchas hit: `MockStamp` stretches to
> parent width → crashes inside a `Row` (bound it with a `ConstrainedBox`); desktop-sized views
> need `tester.view.physicalSize = Size(1600, 1000)` in widget tests; text finders collide with
> mock content ("Focus" appears in mock lists — use `Key`s); the two local docs commits made on
> main pre-branch rode into the squash and rebased away cleanly afterwards (avoid: branch first,
> commit docs on the branch).
> ---
> ## ⏪ PREVIOUS (2026-07-26, phase-1 "core-loop correctness" session)
>
> **State:** `main`, clean, in sync with `origin`. Last commit `a42b180` ("feat: phase 1 remainder -
> core-loop correctness (#3)", squash merge) on top of `f483347` (slice 2). **Phase 1 code is
> complete and merged; two of its exit criteria are manual and still owed by Isaac (below).**
>
> **Phase 1 remainder — core-loop correctness: DONE & merged (`a42b180`).** Shipped, with zero
> schema changes (v1 stays frozen): **immutability enforced** — `updatePausedDuration`/`endSession`
> carry `AND ended_at IS NULL` guards, and a test replays every repository write path against an
> ended row asserting column-identical equality; **pause now persists immediately** (previously only
> resume wrote — architecture.md §3.4 law), advancing the `updated_at` liveness watermark so a
> crashed-while-paused session recovers *exactly*; **crash recovery** —
> `SessionRepository.recoverCrashedSessions()` (transactional, idempotent, called in `main()` before
> `runApp`) closes open sessions with `ended_at = last persisted write`,
> `actual_duration_s = max(0, (updated_at − started_at) − paused_duration_s)`,
> `end_reason = 'crashed'`; history labels crashed entries; **full subject CRUD** — colour palette,
> `source`/`source_name`, edit dialog, archive/unarchive with an archived view, soft delete (history
> joins keep the name); **real-clock smoke test** (~7 s through the real controller, real
> `DateTime.now()`) pinning the active/paused split to wall time. **Verified:** analyze clean, 40
> tests green locally, CI green on the branch AND on main post-merge; six guard/test probes seen RED
> before being trusted (red outputs tabulated in PR #3). Plan + review findings:
> `docs/superpowers/plans/2026-07-26-phase-1-core-loop.md`.
>
> **Process notes (phase 1):** Hybrid mode; the dedicated review (crash recovery + timer
> correctness) returned no Critical and three Important, all fixed pre-PR: (1) the smoke test's
> original upper bound sat exactly on the pause-folded-into-active regression value — the plan
> claimed coverage it didn't have (V2's "defect lives in the plan" again); widened the pause window,
> probed red. (2) Interleaved `end()`/`togglePause()` could resurrect controller state for an ended
> session (DB stayed correct) — fixed with post-await rechecks + a deterministic race test, probed
> red. (3) The plan's own manual checklist contradicted its design decision 1 — a never-paused
> crashed session recovers ~0 s *by design* (honest lower bound); checklist reworded.
>
> **▶ DO THIS NEXT — two things, in order:**
> 1. **Isaac's manual checks (Phase 1 exit criteria, cannot be delegated):** (a) crash-recovery
>    kill test — start, pause/resume, pause again, kill the process, relaunch → history shows
>    `· crashed` with duration ≈ active time before the last pause (an *unpaused* kill shows ~0 s —
>    by design, not a bug); (b) **one-hour wall-clock accuracy** — real 60-min session against a
>    stopwatch with ≥1 pause, recorded duration within 2 s; (c) subject CRUD smoke (create with
>    colour/source → edit → archive → unarchive → delete → history keeps the name). Record results
>    here. Phase 1 is not closed until (a)+(b) are recorded.
> 2. **Phase 2 — the signal (masterplan §7):** post-session survey (`focus_rating` required 1–5,
>    others optional; ≤2 interactions common path, dismissible in 1), `manual_pause` /
>    `idle_timeout` interruptions, the one-tap self-reported distraction button
>    (`kind='self_reported'` — TEXT column, no migration), interruptions in session detail. Exit
>    criteria in masterplan §7 Phase 2 — note the "detail never records app identity" test
>    (focus-enforcement.md §7). No schema changes needed; survey/interruptions tables exist in v1.
>
> **Backlog added this session:** once-a-minute liveness heartbeat (persist `totalPaused(now)` so
> the crashed-unpaused lower bound tightens — no tick counter, no schema change);
> `SessionController.start()` double-tap can insert two open sessions (pre-existing, self-heals via
> recovery as 'crashed').
>
> **Next-session execution:** **Hybrid** (Isaac's standing choice) — inline by default; dedicated
> independent review on the survey-interaction-count widget tests and interruption writes (the
> pieces streak correctness will later depend on).
> ---
> ## ⏪ PREVIOUS (2026-07-26, slice-2 "harden" session)
>
> **State:** `main`, clean, in sync with `origin`. Last commit `f483347` ("feat: slice 2 - harden
> (#2)", squash merge) on top of `2549650` (slice 1). **Slices 1–2 merged. The schema-v1 freeze is
> now ENFORCED by CI, not just declared.**
>
> **Slice 2 — harden: DONE & merged (`f483347`).** Shipped: CI on `windows-latest`
> (`.github/workflows/ci.yml` — one command per step, `build_runner` before analyze/test, 25 tests);
> schema verification harness (`app/drift_schemas/drift_schema_v1.json` + generated
> `app/test/generated/schema*.dart` + `app/test/core/db/schema_verification_test.dart`, which opens
> a FRESH db so `onCreate` runs live code and validates against the committed snapshot with
> `ValidationOptions(validateDropped: true)`); a CI dump-drift guard (re-dump → `git add
> --intent-to-add` → pathspec diff); a freeze-rewrite guard (`git diff --diff-filter=MD origin/main
> -- drift_schemas` — new snapshots allowed, rewrites/deletions fail); one-button backup
> (`app/lib/core/db/backup.dart`, `VACUUM INTO`, save dialog via `file_selector`); MIT LICENSE
> (Nicholas Jonathan Isaac), CONTRIBUTING.md, README roadmap rewritten to masterplan §7 (+ changelog
> row 1.3), masterplan §10 deviation rows, data-model §3.4 reworded to "immutable once ended",
> focus-enforcement §4 Windows notifications ⚠️. **Verified:** every guard was seen RED before
> being trusted (probe column/table/index for the verifier; probe dumps for the diff guards — all
> outputs in PR #2); CI green on the branch AND on main post-merge; Isaac ran the manual backup
> check — passed. Plan: `docs/superpowers/plans/2026-07-26-slice-2-harden.md`.
>
> **Process notes (slice 2):** Hybrid mode again; the dedicated review verified the harness against
> drift_dev source and found the **coordinated-regeneration escape** (edit tables + re-dump +
> regenerate → both original guards green) — closed by the freeze-rewrite CI step + a CONTRIBUTING
> rule. It also caught a deprecated-API usage that would have failed CI analyze. Separately, the
> freeze-rewrite guard's first CI run failed on its own bootstrap (a NEW snapshot is an Addition vs
> main) — fixed with `--diff-filter=MD`; the guard is live now that the snapshot is on main.
>
> **▶ DO THIS NEXT — Phase 1 remainder (core-loop correctness).** Masterplan §7 Phase 1 minus what
> slice 1 shipped: **crash recovery** (on launch, find sessions with `ended_at IS NULL`, write
> `end_reason = 'crashed'`; recovered sessions excluded from future streak inputs), **full subject
> CRUD** (colour, `source`/`source_name`, archive — `archived` leaves the active list but keeps
> history), **the immutability test** (no session field mutates after end except `ended_at`,
> `actual_duration_s`, `end_reason`), and the **wall-clock accuracy check** (a one-hour real session
> within 2 s — needs a human-run session or a clock-injected long test; see Phase 1 exit criteria).
> Timer rules in architecture.md §3.4 remain law. The existing seam: `ActiveSession`
> (domain), `SessionRepository` (data), `SessionController` (presentation), providers in
> `app/lib/core/providers.dart`. **Locked workflow:** plan → branch → implement (TDD) → verify with
> output seen → PR → squash merge → update this handoff.
>
> **Next-session execution:** **Hybrid** (Isaac's standing choice, confirmed twice) — inline by
> default; dedicated independent review on **crash recovery and timer-correctness** work, the
> correctness-critical core of Phase 1. Manual verification steps route to Isaac.
> ---
> ## ⏪ PREVIOUS (2026-07-26, slice-1 "usable study session" session)
>
> **State:** `main`, clean, in sync with `origin`. Last commit `2549650` ("feat: slice 1 - usable
> study session (#1)", squash merge of PR #1) on top of `ae37ff5`. **Slice 1 merged; schema v1 is
> now FROZEN — every schema change from here is additive-only (masterplan §5).**
>
> **Slice 1 — usable study session: DONE & merged (`2549650`).** The re-slicing decision was made
> with Isaac at session start: first merge is a *usable session*, not V2's ten-task foundation.
> Shipped: Flutter Windows app under `app/` (pinned `drift`/`drift_dev` exactly 2.34.0, Riverpod
> 3.3.2); Drift schema v1 in `app/lib/core/db/tables.dart` (7 tables, 9 enforced FKs, survey rating
> CHECKs, 6 indexes — partial per data-model.md §6); race-safe local-user bootstrap
> (`app/lib/core/db/local_user.dart`, fixed UUIDv7 in `app/lib/core/ids.dart`); subject create/list
> (`app/lib/features/subjects/`); pure-Dart `ActiveSession` timing state machine
> (`app/lib/features/session/domain/active_session.dart` — elapsed always computed from timestamps);
> session persistence + history join (`app/lib/features/session/data/session_repository.dart`); UI
> (subject list → timer screen with pause/resume/end → history). **Verified:** 22 tests green,
> `flutter analyze` clean, Windows release build succeeds, and Isaac ran the 6-step manual checklist
> at the keyboard — all passed, including persistence across restart. Plan (with design decisions
> and review findings): `docs/superpowers/plans/2026-07-26-slice-1-usable-session.md`.
>
> **Process notes (slice 1):** Hybrid mode ran as designed — inline execution, one dedicated
> independent review on the schema+bootstrap tasks. That review caught a **now-or-never plan
> defect**: the plan's own table listing had silently dropped data-model.md §3.5's
> `CHECK (rating BETWEEN 1 AND 5)` constraints, which SQLite cannot add after the freeze. Fixed
> in-schema before merge, plus a nine-FK freeze-guard test (`PRAGMA foreign_key_list`) it
> recommended. This is V2's "every defect was in the plan" lesson recurring — the review-in-
> proportion-to-risk bet paid for itself in one finding.
>
> **Slice 1 design deviations (recorded, owed masterplan §10 rows in the harden slice):**
> `sessions.goal_id` omitted from v1 (Phase 6 adds column+FK together via additive
> `ALTER TABLE ... REFERENCES`); `users.email`/`password_hash` NOT NULL with sentinel seeds
> (`local@device.invalid`, `''`); `email` is TEXT UNIQUE case-sensitive vs spec's CITEXT (decide
> `COLLATE NOCASE` vs app-layer when auth nears); data-model.md §3.4's immutability wording needs
> correcting to "immutable once ended" (pause bookkeeping writes `paused_duration_s`/`updated_at`
> while in progress).
>
> **▶ DO THIS NEXT — harden slice.** Scope, per the slice-1 plan's "Deferred" section:
> 1. **CI on `windows-latest`**: analyze + test on push. One command per step (pwsh exit-code
>    gotcha), and `dart run build_runner build` must precede analyze/test because `*.g.dart` is
>    gitignored (root `.gitignore` line 13, carried from V2 deliberately).
> 2. **Migration harness + schema-v1 verification test**, with `validateDropped: true` and the
>    `git add --intent-to-add` dump guard (both V2 holes). Guards must be *demonstrated* capable of
>    failing — break the schema locally, watch the guard go red, revert.
> 3. **One-button database backup** (copy to chosen folder; opens as valid SQLite).
> 4. **Docs hygiene**: rewrite README roadmap to match masterplan (+ README changelog row —
>    required), MIT `LICENSE`, `CONTRIBUTING.md`, correct focus-enforcement.md §4 (R1 ⚠️), add the
>    masterplan §10 rows for the deviations above.
> Then follow masterplan §7 from Phase 1's remainder (crash recovery, subject CRUD, session-field
> immutability test) onward. **Locked workflow:** agree scope → plan → branch → implement → verify
> (exit criteria run, output seen) → PR → squash merge → update this handoff.
>
> **Next-session execution (chosen this handoff):**
> - **Mode: Hybrid** — inline by default; dedicated independent review pass on the migration
>   harness and its guards (the slice's highest-risk work). No per-role subagent model table needed.
> ---
> ## ⏪ PREVIOUS (2026-07-25, V3 bootstrap session)
>
> **State:** `main`, clean, in sync with `origin`. Last commit `ae37ff5` ("Updated README") on top of
> `a60a867` ("docs: start build iteration V3 with the design carried forward"). Repository was
> **documentation only — no application code in V3 yet.**
>
> **What that session did.** Build iteration V2 was abandoned and V3 started fresh at
> `github.com/eliminated/nerdv3` (local `C:\Projects\nerdv3`). The four design documents, README,
> CHANGELOG, LICENSE, `.gitignore` and `CLAUDE.md` were carried across intact. The README's
> iteration-history table was filled in with honest V1 and V2 post-mortems, and `docs/masterplan.md`
> gained a **§1a V2 post-mortem** plus verified environment facts. Nothing was implemented.
>
> **Deliberately NOT carried over:** V2's Phase 0 implementation plan and the 16 brief/report
> process artifacts. Recoverable from `github.com/eliminated/nerdv2` if wanted.
>
> **Deliberately NOT created:** placeholder directories (V2 proved empty placeholders cause real
> problems).
>
> **Its "DO THIS NEXT" — re-slice Phase 0 before writing any code — was executed on 2026-07-26:**
> Isaac chose the "usable study session" first slice and hybrid execution. See the LATEST block.
> ---

---

## 🗺️ Grand master plan

NerdyApp is a Windows-first, offline-first study companion that helps a learner hold attention on one
thing, keep a study habit alive, and see the work they actually did. The device is the source of truth;
there is no server, no auth and no sync before v1.0. `docs/masterplan.md` remains the governing document
for **sequencing and product decisions** — it supersedes the README roadmap where they disagree — with
one exception: its §3 **locked decision 1 (Flutter) is superseded** by
`docs/superpowers/specs/2026-07-27-v3-desktop-stack-change.md`, which is governing for **stack and
architecture**. Each merge should still leave a usable app (L3).

**Iteration status:** still build iteration **V3**. Phases 0–2 were completed in Flutter and are
being **re-implemented** in Electron + Vue 3 + TypeScript. The phase *sequence and specs below are
unchanged* — what changed is the client technology, which is a stack change inside a surviving plan,
not a from-scratch restart (see the stack-change spec's preamble). Phases 0–2 are therefore
"designed and proven, awaiting port", not "to design".

Phases (from `docs/masterplan.md` §7, as re-sliced):

- **Slice 1 (Phase 0 core + Phase 1 timer basics)** — **DONE** (`2549650`) — scaffold, frozen schema
  v1, local user, subjects, start/pause/end sessions, history
- **Slice 2 — Harden (Phase 0 remainder)** — **DONE** (`f483347`) — CI, schema verification +
  freeze guards (proven failable), backup, docs
- **Phase 1 remainder — Core loop** — **DONE** (`a42b180`) — crash recovery, subject CRUD,
  immutability tests, wall-clock accuracy (code merged; manual exit checks a+b still owed)
- **Phase 2 — The signal** — **CODE DONE** (`fb9da40`) — survey persistence + interruption log
  (manual verification still owed before the phase is declared done)
- **V3 pivot — Electron rewrite** — **IN PROGRESS**, now landing on `main` (the staging branch
  `feat/v4-electron-rewrite` was retired when PR #8 merged) — stack change recorded, schema ported,
  Flutter retired to `app-flutter/`. **Phases 0–2 must be re-implemented in the new stack before
  Phase 3 starts.** Rewrite slices: **P31A** (core, merged) → **P31B** (shell, merged) → **P31C**
  (ui package + views + survey — **code-complete, 19/19 tasks**; PR #9 merged, **PR #10 open**) →
  **P31D** (parity verification, **next**).
  *(The `V3-A…D` slice names are retired — see the naming note in the LATEST block.)*
- **Phase 3 — Focused mode (Tier 1)** — TODO — fullscreen sessions, escapes detected and logged
- **Phase 4 — Topics & mastery** — TODO
- **Phase 5 — Consistency & insight** — TODO — strict streak, heatmap, analytics
- **Phase 6 — Goals & routines** — TODO (adds `goals`, `routines` tables + `sessions.goal_id`)
- **Phase 7 — Companion tools** — TODO (adds `notes` table)
- **Phase 8 — Export & durability** — TODO
- **Phase 9 — Finish** — TODO — installer, polish, `v1.0.0`

## ✅ Completed

- **P31C-1 — the `ui` package (tasks 1–8 of 19)** (`9207f20`…`d89aa79`, 2026-07-29, **UNMERGED** on
  `feat/p31c-1-ui-shell`) — full write-up in the LATEST block. The `ui` workspace package, Modernist
  theme + bundled Archivo, `MockStamp` + example data, `AppRoot` + shell, **decision C1**, `core`
  field validators, allowlist 10 → 13, Subjects with full CRUD. 264 tests; 27 probes red; two tests
  found that could not fail. **The app is not yet wired to it and has not been launched.**

- **Phase 2 — the signal** (`fb9da40`, 2026-07-26) — full write-up in the LATEST block. Survey
  persistence with a normally-ended guard, interruption log whose API cannot express app identity,
  inline read-back in Stats. 81 tests; eight guards probed red; two agent passes (design + review).
- **Modernist UI shell** (`3df3bad`, 2026-07-26) — full write-up in the LATEST block. Sidebar
  shell, seven views (real + stamped mocks), mode prompt, survey shell, session mode recorded.
  48 tests; Windows build verified.
- **Phase 1 remainder — core-loop correctness** (`a42b180`, 2026-07-26) — full write-up in the
  LATEST block. Crash recovery, enforced immutability, pause persistence, subject CRUD, real-clock
  smoke test. 40 tests; six probes seen red.
- **Slice 2 — harden** (`f483347`, 2026-07-26) — full write-up in the LATEST block. CI + three
  schema guards all seen red before trusted; backup; project docs. 25 tests.
- **Slice 1 — usable study session** (`2549650`, 2026-07-26) — scaffold, frozen schema v1, local
  user, subjects, session timer with pause, history. 22 tests, manual checklist passed by Isaac.
- **V3 bootstrap** (`a60a867`, `ae37ff5`, 2026-07-25) — new repo, docs carried across, post-mortems
  written, environment facts recorded in masterplan §1a.

- **V3-B — Electron shell, IPC, two executables** (PR #7 → `faad665`, 2026-07-27, merged into
  `feat/v4-electron-rewrite`, **not on `main`**) — full write-up in the LATEST block. The app runs:
  a real session, persisted, surviving a restart. `node:sqlite` confirmed working in Electron.
  207 tests; 29 probes red; two reviews that found a live exploit, a polluted real database, a
  session-killing second instance, and a backup that destroyed its predecessor.

- **V3-B — Electron shell, IPC, two executables** (PR #7 → `faad665`, 2026-07-27, merged into
  `feat/v4-electron-rewrite`, **not on `main`**) — full write-up in the LATEST block. The app runs:
  a real session, persisted, surviving a restart. `node:sqlite` confirmed working in Electron
  43.2.0. A 10-operation preload allowlist, two executables, and one contract suite run against
  both bindings. 207 tests; 29 probes red; two reviews that found a live exploit, a polluted real
  database, a session-killing second instance, and a backup that destroyed its predecessor.

- **V3-A — `core` in TypeScript** (PR #6, 2026-07-27, merged into `feat/v4-electron-rewrite`, **not
  on `main`**) — full write-up in the LATEST block. npm workspace, `SqliteDriver` over
  `node:sqlite`, `ActiveSession`, four repositories behind port interfaces, privacy guard, CI.
  107 tests; 19 guards probed red; three-reviewer independent pass that found five live privacy
  bypasses, a silent transaction-atomicity hole, and immutability that was not real.

- **V3 pivot — stack change + foundations** (`b4cd16e`, `a695f8d`, `b63d016`, 2026-07-27, **unmerged**
  on `feat/v4-electron-rewrite`) — decision record, byte-faithful `schema.sql`, Flutter retired to
  `app-flutter/`, CI repointed. No application code yet.

**Patterns/conventions established (reuse, don't reinvent):**

*Stack-independent (these survive the rewrite — they are the reason it is a port, not a redesign):*

- **The seven carried-over invariants** in V3 spec §4: frozen schema; elapsed time always from
  timestamps; persist on every state change; crash recovery to `end_reason='crashed'` at the last
  write, clamped; post-end immutability enforced at the data layer; one append-only `manual_pause`
  row per completed pause with state cleared *before* the write await; survey rules; the privacy
  line; the Modernist design.
- Timestamps stored as **epoch seconds** — sub-second precision does not exist; compare instants at
  second granularity, never assert a UTC flag on a round-tripped value.
- Tests assert **exact sets** for schema shape so the freeze is bidirectional, and **exact counts**
  for event rows so a duplicate is caught (`isNotEmpty` would not have caught the pause bug).
- **Every mandated test must name the change that would make it fail** — and guards are *seen red*
  before being trusted. This caught real bugs three times this project.
- Conventional Commits; GitHub Flow, squash PRs; README edits **require** a README-changelog row;
  **three distinct numbers** — build iteration `V3` ≠ release version `v0.*.*` ≠ plan id
  `P<iteration><plan><slice>`. **`CLAUDE.md` is TRACKED as of 2026-07-29** (previously git-ignored;
  un-ignored so it survives a machine move). It is still **badly stale** — it describes a
  pre-scaffold Flutter repo — and is owed a rewrite; `docs/masterplan.md` and the V3 spec remain
  governing regardless.
- **Ask the complementary question to every guard.** Probing red proves it catches the failure you
  imagined. Also ask an independent party: "how would you defeat this *without* it going red?"
  That question, and only that question, found the five live privacy bypasses in V3-A.
- Mock/placeholder content lives in exactly one module and always renders inside a visible stamp;
  the UI never claims a capability the app lacks.

*Flutter-specific (now historical — `app-flutter/`, read them as the reference implementation):*

- Feature-first `lib/features/<feature>/{domain,data,presentation}`; domain imported neither Flutter
  nor Drift; DI via `core/providers.dart` with `databaseProvider` overridden in tests.

## 🔜 Future slices (ordered)

1. **P31C-1, tasks 9–14 — finish the dressed shell (START HERE).** The plan
   `docs/superpowers/plans/2026-07-28-p31c-ui-package.md` carries the real code for every step;
   resume at **Task 9** and work in order.
   **9** `StatsView` — real history list, each row expanding **in place** to `sessionDetail(id)`,
   `forgetSessionDetail` on collapse, `· crashed` labelled, and an unsurveyed session saying so
   rather than showing a zero (a `0` would later read as a real bad rating).
   **10** `TodayView` (real "start a session" card) + `SettingsView` (real backup; a cancelled backup
   must say *cancelled*, never claim a path).
   **11** Schedule / Goals / Library — 100% stamped, each inside a single `MockStamp`.
   **12** `FocusBar` — 96px tabular timer, `PAUSED`/`FOCUS` chips, distraction button showing the
   count `logSelfReport` returns, latched End. **Elapsed always from
   `ActiveSession.restore(snapshot).elapsedMs(now)`; import from `@nerdyapp/core/domain`, not the
   package root, which drags `node:sqlite` into a browser bundle.**
   **13** Wire `renderer/main.ts` to `AppRoot`, delete `App.vue`, **build and launch, and settle the
   font/CSP question with output seen**.
   **14** Rewrite `runSmokeFlow` against the new DOM (keep every assertion, especially *the clock
   freezes while paused*), run both smokes against a throwaway `--nerdy-data-dir`, confirm the real
   database gained no rows, open PR-1, **dispatch the C1 review**.
2. **P31C-2 — the session flow** on `feat/p31c-2-session-flow`, after PR-1 merges. Tasks 15–19:
   `saveSurvey` (allowlist 13 → 14) · the interaction counter **and its probe, whose two
   zero-assertions are the point** (`wrapper.trigger('click')` and a direct `.value` assignment must
   count **zero**) · `SurveyDialog` · `ModePrompt` · the flow that attaches the survey to *the session
   that just ended* · the eight budget tests · smoke extension · **the budget review**.
3. **P31D — parity verification.** Re-earn the Phase 1/2 gates in Electron: the three Phase 2 exit
   criteria (with the interaction budget counted mechanically), crash recovery, and the one-hour
   wall-clock accuracy check. Replace the retired drift schema guards with a
   `schema.sql`-vs-live-database test. **Isaac's manual walkthrough of the seven views belongs here** —
   jsdom has no layout, so nothing in P31C can see whether the window looks right.
4. **Phase 3 — Focused mode (Tier 1)** — only after parity. Opens with the Focus Assist spike (R1),
   now against Electron main-process APIs; inherits `idle_timeout` (`N` open), D2 (the ~10s
   threshold), and the first legitimate `detail` write. **It is also the first producer that makes a
   main → renderer push channel real** — decision C1 is shaped so that is one call site into the
   existing `invalidate()`.

**Backlog / deferred (non-blocking):** **C2 — whether the collapsed sidebar persists across launches**
(one `localStorage` line, but it would be the first UI preference the app stores, and where
preferences live is a Phase 9 question; ships unpersisted); **9 high-severity npm advisories**, all
dev-only transitives, fixed only by a breaking eslint 10 upgrade; masterplan §3 decision 1 and §10
still need a row recording the stack change; `verify-build-isolation.mjs`'s example-data marker list is hand-maintained and
its chunk inclusion is order-dependent (one chunk today); `nerdyapp-test.js` retains a bare
`import "node:sqlite"` side effect, so the demo build would refuse to boot on an Electron lacking
it; `app.setName()` is never called, so Electron derives its own cache tree from the package name;
save dialogs are not window-modal; `actions/checkout@v4` and `actions/setup-node@v4` target the deprecated Node 20 on
runners (forced to 24 — non-blocking annotation, bump when convenient); consider
`erasableSyntaxOnly: true` in `tsconfig.base.json` if anything ever needs to load `core` through
plain `node` (parameter properties would have to go); README describes a Flutter
app throughout and will need a rewrite (plus its required changelog row) once V3 runs;
liveness heartbeat for unpaused-crash duration bound;
`start()` double-tap orphan session (self-healing); README badge `TODO` (needs public repo); V1
post-mortem period detail in README iteration table; fork-PR CI trigger (`on: pull_request`) if
outside contributors ever arrive; `users.email` COLLATE NOCASE decision (recorded in masterplan
§10, due when auth nears).

## 🧭 Workflow (locked)

Per slice: agree scope → write the plan (`docs/superpowers/plans/`) → branch (`feat/...`) →
implement (TDD on correctness-critical code) → verify against stated exit criteria — **run and
output seen**, "should work" is not evidence → PR → squash merge → update this handoff.
Hybrid execution: inline by default, dedicated independent review on schema/migration-class work.
**Manual verification cannot be delegated** — launching the app, creating data, restarting and
confirming persistence is routed to Isaac, never claimed by an agent.

## ⚠️ Gotchas / hard-won lessons

**P31C / Vue + the `ui` package (2026-07-29, verified this session):**

- **EVERY SOURCE-SCANNING GUARD IN THIS REPO FIRES ON ITS OWN DOCUMENTATION.** Three times this
  session — the boundary guard on `ui/src/index.ts`, the write-confinement guard on
  `app/src/shared/ipc.ts`, the honesty guard on `MockStamp.vue` — a comment *describing* what the
  guard forbids read to the guard as the real thing. That is designed: comment stripping was tried in
  V3-A and failed **unsafely**. Always reword the comment; never loosen the guard.
- **A guard asserting an empty offender list passes vacuously if the walk finds nothing.** Add a test
  that the walk found files. Probed: with a wrong `SRC`, all three theme guards reported ✓ and only
  the vacuity test caught it.
- **A fixed clock makes `ORDER BY created_at DESC, id DESC` undetermined**, so "the decoy is not row
  zero" is not true just because you wrote the decoy second. Advance the clock, and have the test
  **assert its own precondition** — otherwise it goes vacuous silently.
- **`import.meta.url` is not a `file:` URL under vitest's jsdom environment** — vite serves it over
  http and `fileURLToPath` throws "The URL must be of scheme file". Use `process.cwd()`.
- **ESLint cannot type-check inside an SFC, and the failure reaches one file further than expected.**
  Its TS program does not run `<script setup>` compilation, so compiler macros are unresolvable — and
  a **`.ts` that imports a `.vue`** gets an `error`-typed binding too. The `no-unsafe-*` family is off
  for both; `vue-tsc` is what checks SFCs, and that it still catches a real type error was probed.
- **`no-undef` must be off for TS/`.vue`** — it has no idea what `lib` a file compiles under and
  reports `window` in the renderer.
- **`require-await` fires on port implementations** whose bodies are synchronous. `async` is
  load-bearing there for the reason P31A recorded: it turns a refusal into a rejection rather than a
  synchronous throw out of a Promise-returning function.
- **The same refusal has two shapes.** Raw `ValidationError` (`.name`) from `core`; `IpcError`
  (`.kind`) after structured clone. Read both, or every test sees a different kind from production.
- **A shell probe that silently fails to apply reports a meaningless green.** Two probes this session
  did not apply (CRLF, and HTML-entity quoting) — the harness asserted the edit applied and refused
  to report. Always assert the edit landed, and verify the restore byte-identical; `git checkout --`
  cannot restore an untracked file.

**V3-B / Electron (2026-07-27, verified this session):**

- **Ask what the artefact DOES, not only what the code says.** Every guard in V3-B inspected
  source, and the two worst findings were invisible to all of them: a working navigation exploit,
  and a smoke run that had been writing junk into the real database for hours. Both needed someone
  to run the built app and look at the file on disk.
- **A sandboxed preload must be CommonJS.** `"type": "module"` makes electron-vite emit ESM,
  Electron's sandbox has no ESM loader, and the only symptom is `window.nerdy` being `undefined`.
  The other "fix" — `sandbox: false` — is not a fix.
- **`will-navigate` is the vector, not `window.open`.** Verified: a child window does NOT inherit
  the preload bridge, but navigating the existing window does — and the meta CSP does not follow,
  because it belongs to the document that just went away.
- **`ELECTRON_RENDERER_URL` needs an `app.isPackaged` gate**, or an env var makes an attacker's
  page *be* the app window.
- **`--user-data-dir` is a RESERVED Electron switch.** Re-purposing it gives one flag two meanings;
  use a distinct name.
- **`requestSingleInstanceLock` is load-bearing here**, because crash recovery at launch cannot
  distinguish a running session from a crashed one.
- **`VACUUM INTO` must go to a temp sibling then rename.** Deleting the target first inverts the
  guarantee: a failure leaves no backup at all.
- **Asset paths cannot come from `import.meta.url`** in main-process code — rollup hoists shared
  code into `chunks/`, so it points at the chunk. Nor from `app.getAppPath()`, which returns the
  directory of the script Electron was handed. Entry files are rollup *inputs*, never chunked, so
  they are the one stable anchor.
- **`build.outDir` resolves against `root`**, and `renderer.root` is `src/renderer`, so an
  unpinned renderer builds somewhere the main process is not looking.
- **`@nerdyapp/core` must be EXCLUDED from `externalizeDepsPlugin`** — it is a workspace package
  exporting raw TypeScript, so externalizing hands Node a `.ts` file at runtime.
- **The renderer must import `@nerdyapp/core/domain`, not the root** — the root drags
  `node:sqlite` into a browser bundle.
- **`tsc` cannot resolve a `.vue` import at all.** Use `vue-tsc`, and do NOT add a
  `declare module '*.vue'` shim: it types every component as `any` and silences the checking.
- **ESLint crashes rather than reports** on files outside every tsconfig when type-aware rules are
  on. Exempt `**/*.cjs`, `**/*.mjs`, config files, and build output.
- **A test comparing two things derived from the same constant cannot fail.** The IPC surface test
  compared `CHANNELS` to `CHANNELS.map(...)`. Drive one side off the implementation.

**V3-A / TypeScript stack (2026-07-27, verified this session):**

- **Never pipe a test run through `grep` to check it.** `npx vitest run … | grep -E "Tests "` does
  two harmful things at once: the filter hides failure lines that do not match (here, `Errors 1
  error` and the `Unhandled Errors` banner), and the pipeline's exit code becomes **grep's**, not
  the runner's. A suite that was already failing locally read as green four times and only broke on
  CI. Capture the exit code explicitly (`cmd > log 2>&1; echo $?`) and grep the log afterwards.
- **All tests passing is not the same as the run passing.** vitest exits non-zero on an unhandled
  rejection while reporting `107 passed`. Anything that abandons a promise — including code that
  deliberately refuses one — must attach a handler, or Node takes the process down elsewhere.
- **A guard probed red proves it catches the failure you thought of — nothing more.** The privacy
  guard was probed red four ways and still had five live bypasses, found only by an adversarial
  reviewer asked "how would you leak identity *without* this going red?". Probing is necessary and
  not sufficient; the complementary question has to be asked out loud.
- **A validator's SHAPE is not its VOCABULARY.** `/^[a-z_]+$/` on `kind` read like a privacy
  control and was not one: nearly every app name slugs into it. When a field exists to constrain
  meaning, enumerate the allowed values.
- **`readonly` is not immutability.** It blocks reassigning the field, not mutating the object the
  field points at, and it is erased at runtime. Hold instants as epoch numbers, hand out copies,
  and `Object.freeze` the instance. Dart's `final` + immutable `DateTime` gave this for free.
- **A `Promise`-returning method must never throw synchronously.** `Promise.all([...])` and a bare
  `.catch()` do not catch it. Mark the method `async` — that is what makes every failure a
  rejection.
- **`transaction(fn)` with a generic `T` silently accepts an `async fn`** and destroys atomicity:
  `RELEASE` runs while the body is in flight. Refuse thenables at runtime, not only in the type.
- **`node:sqlite` refuses to bind a JS boolean** ("Provided value cannot be bound to SQLite
  parameter N"). Convert to 0/1; the `BindValue` type deliberately excludes `boolean` so it is a
  compile error.
- **`Math.trunc` returns `-0`** for anything in (-1000, 0), and `-0 !== 0` under `Object.is`, so a
  test comparing to `0` fails while both print as "0". Normalise at the conversion boundary.
- **ESLint 9's `eslint .` discovers js/mjs/cjs ONLY.** Without an explicit `files: ['**/*.ts']` the
  entire TypeScript tree lints silently clean — an unfailable guard.
- **`tsc --build` at a workspace root needs a root project.** Without one it exits 0 having checked
  nothing. Fan the script out over workspaces instead.
- **SQLite cannot nest `BEGIN`; `SAVEPOINT` can.** And `ROLLBACK TO` does not pop the savepoint —
  it must be followed by `RELEASE`.
- **`sqlite_master` guards that enumerate only tables and indexes are blind to triggers and views.**
  A trigger writes a table from inside the database; a view lets a reader read it without naming
  it, defeating any source scan keyed on the table name.
- **NodeNext resolution needs `.js` extensions on relative imports** (vitest resolves them to
  `.ts`). Chosen over `"bundler"` so plain `node`, `tsx`, vitest and any bundler all work.
- **TypeScript parameter properties cannot be run by Node's native type stripping**
  (`ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX`), and `core`'s `exports` points at raw `src/index.ts`. Fine
  under vitest and any bundler; only bites if something loads the package through plain `node`.
- **`git checkout --` cannot restore an UNTRACKED file**, so a probe harness that mutates a
  brand-new file and "restores" it that way silently leaves the mutation in place and the following
  probes report the previous one. Every probe needs an assertion that its edit applied and a
  verified byte-identical restore.

**V3 / environment (2026-07-27):**

- **`cmd.exe` rejects a leading `&`** (`& was unexpected at this time.`) and aborts the whole line —
  that is PowerShell's call operator. Cost a debugging round when the app "wouldn't launch". Give
  cmd-safe commands: the quoted path alone, or `start "" "<path>"`.
- **`cd` DOES NOT CHANGE DRIVE in cmd.exe — it needs `cd /d`.** Now that the repo is on `D:`, a
  handed-over `cd D:\Projects\nerdv3\... && npx …` silently leaves the shell on `C:`, so `npx`
  runs OUTSIDE the project: it installs fresh copies of `electron-vite` and `electron` into the
  npx cache, then fails with `Cannot find module 'electron/package.json'` and
  `Unable to find Electron app at C:\Users\PC\out\main\nerdyapp.js`. Both messages point at the
  build; neither has anything to do with it. **Always hand over `cd /d`.** Launching now has
  scripts — `npm run start` and `npm run start:test` in `packages/app` — so the raw path is never
  needed.
- **A directory is locked while any shell sits in it.** `git mv app app-flutter` failed with
  "Permission denied" purely because a cmd window was at `C:\Projects\nerdv3\app>`. Check for that
  before hunting processes.
- **The Bash tool is sandboxed out of `%APPDATA%`**; copy a file into the scratchpad to inspect it.
- **Node 25 has `node:sqlite` built in** — no native module needed to read the database. Whether
  *Electron's* bundled Node exposes it is **unverified**; check before designing around it.
- **Don't infer verification from "all tests pass".** It meant the automated suite; the database
  proved the manual walkthrough never ran. Check the artefact, not the sentence.

**Flutter-era (still true of `app-flutter/`, and mostly true in spirit for the port):**

Verified in V2 (full detail in `docs/masterplan.md` §1a and `CLAUDE.md`):

- **`drift` and `drift_dev` must both pin to exactly `2.34.0`** — at 2.34.1+ the schema CLI won't
  compile; green `build_runner` does not prove the schema tooling is intact.
- **Drift reads `DateTime` back as local time** (integer epoch seconds — sub-second precision is
  lost). Compare instants, never assert `isUtc`.
- **`ValidationOptions.validateDropped` defaults to `false`** — a verification test at defaults
  misses an added table/index.
- **`git diff --exit-code` misses new untracked dump files** — precede with
  `git add --intent-to-add`.
- **GitHub Actions `pwsh` propagates only the last command's exit code** — one command per step.
- **Never `pumpAndSettle()` while a `CircularProgressIndicator` is on screen.**
- **`main()` must call `WidgetsFlutterBinding.ensureInitialized()`** before path_provider.
- **Never `git add -A`.**
- **For every mandated test, name the change that would make it fail** — otherwise it isn't a test.

New in slice 1 (verified this session):

- **`*.g.dart` is gitignored at the repo root** (deliberate, from V2). Fresh clones and CI must run
  `dart run build_runner build` before `flutter analyze`/`flutter test`.
- **Drift + Riverpod widget tests:** disposing a drift-backed `StreamProvider` schedules a close
  timer. End widget tests with `await tester.pumpWidget(const SizedBox()); await tester.pump(const
  Duration(seconds: 1));` — the final pump must advance the fake clock (a bare `pump()` doesn't),
  or the pending-timer invariant fails. See `subject_list_screen_test.dart`.
- **Two concurrent `flutter test` runs collide** copying `sqlite3.dll` into `build\native_assets\`
  (errno 183 tool crash). Never run test invocations in parallel in this repo.
- **A failed widget test can hang `flutter_tester` ~10 minutes** (default per-test timeout). Use
  `--timeout 60s` when iterating.
- **Drift `.check()` columns trip the `recursive_getters` lint** — false positive; suppressed
  file-wide in `tables.dart` with an explanatory comment.
- **`@TableIndex.sql` works on drift 2.34.0** for partial/DESC indexes and keeps them inside
  drift's schema model (visible to future schema dumps), unlike `customStatement` in `onCreate`.

New in slice 2 (verified this session):

- **The schema CLI (`drift_dev schema dump/generate`) compiles at the 2.34.0 pin** — its compiling
  at all is itself a canary for pin drift.
- **`migrateAndValidate` at 2.34.0:** use `package:drift_dev/api/migrations_native.dart` and
  `options: const ValidationOptions(validateDropped: true)` — the bare `validateDropped:` param and
  `api/migrations.dart` import are deprecated and fail `flutter analyze`.
- **A branch-vs-main freeze guard is inert for snapshots not yet on main** (they diff as Additions).
  `--diff-filter=MD` is what makes new dump files legal while rewrites fail. Guard activates only
  once the snapshot lands on main.
- **The runtime verifier cannot see STRICT flips, `clientDefault`, or date-storage options** — the
  CI dump guard is load-bearing for those (comment in `schema_verification_test.dart`).
- **`VACUUM INTO` needs the target file absent** — delete first; it is the WAL-safe backup method
  (a raw file copy can miss un-checkpointed writes).
- **`gh pr create` with a multiline `--body` here-string mangles on embedded quotes in this
  PowerShell setup** — write the body to a file and use `--body-file`.

New in the phase-1 session (verified this session):

- **`package:drift/drift.dart` exports `isNull` AND `isNotNull`**, which collide with
  flutter_test's matchers — import drift with `hide isNull, isNotNull` in test files that need
  `Value`/companions.
- **`flutter test`/`pub get` leaves phantom CRLF-only modifications** on
  `app/windows/flutter/generated_plugin_registrant.cc` and `generated_plugins.cmake` (empty
  content diff). `git checkout -- <paths>` before committing; never commit them incidentally.
- **Real-clock smoke-test bounds must not sit on a regression value**: with delays 2s/3s/2s, a
  pause-folded-into-active regression yields wall ≥7 s, strictly above the [3, 6] active bound.
  If those delays change, re-derive the bounds (the review caught the original 2s/2s/2s version
  passing under the fold regression).
- **Async Riverpod notifier methods need post-await state rechecks** — two tap handlers can
  interleave across an `await`; re-check `identical(state, s)` (or the session id) before
  assigning, or a racing pause resurrects an ended session in the UI.

New in the phase-2 session (verified this session):

- **Clear state BEFORE the last await, not after.** Any window where a method is suspended while
  `state` still describes the old situation is a window another handler will observe — this is how
  one pause got logged twice. Corollary: **tracing async orderings by hand is not proof.** For every
  race test, write the mirror ordering (A-then-B *and* B-then-A) — the bug lived in the one I hadn't.
- **`tester.enterText` dispatches neither a pointer nor a key event** (it goes through the text-input
  channel), so it cannot drive interaction counters or `Focus.onKeyEvent` handlers. Use
  `tester.sendKeyEvent`.
- **`LogicalKeyboardKey` overrides `==`, so it cannot key a `const` map** — use a `static final`.
- **A `MockStamp`/`Container` stretches to its parent's width**, so it crashes with "BoxConstraints
  forces an infinite width" inside a `Row`; bound it with a `ConstrainedBox`. Long labels in a `Row`
  overflow the default 800×600 test surface — prefer `Wrap` for action/label rows.
- **Never build a drift stream inside `build()`** on a widget with a ticker: a fresh subscription per
  second. Hoist it into the `State`.
- **`Navigator.pop` resolves its target with `lastWhere(isPresent)`**, so a *second* pop issued while
  the first route is still `popping` takes the route BENEATH — a double-tapped "End session" unwound
  the whole shell. Latch buttons that pop after an `await`.
- **A source-scan guard must forbid *reaching* a table, not enumerate write syntaxes.** drift offers
  generated managers, companions, aliases and batches, and `customStatement` SQL bypasses all of
  them — and anchoring the SQL regex on `customStatement(` misses SQL held in a variable (probed).
- **Watch the *other* free-text column.** The privacy line names `detail`, but `kind` was an
  unvalidated `String`: `'app_switch:chrome.exe'` would have persisted a filename with every
  `detail`-shaped guard green.
