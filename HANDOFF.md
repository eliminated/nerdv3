# Session Handoff — NerdyApp (nerdv3) — 2026-08-12

> **New session: read this fully before touching anything.** You are picking up NerdyApp, a
> Windows-first study companion. This file is the orientation layer. The **deep, chronological
> record is `docs/superpowers/HANDOFF.md`** — its top "LATEST" block is authoritative on detail
> and history; this file exists so you know where to start. Read this, then that block, then
> `CLAUDE.md`.

## TL;DR

NerdyApp is an offline-first desktop study timer: you pick a subject, run a session, rate it
afterwards, and the app keeps an honest record of how focused you actually were. It is being
rebuilt in **Electron + Vue 3 + TypeScript** (build iteration **V3**). Phases 0–2 are
re-implemented, merged and **verified against the real product**; **Phase 3 Tier 1 is now
functionally complete except `idle_timeout`** — P32A (the focused shell) and P32B (the escape log)
are both merged.

**`main` is clean, pushed, and all eight gates were verified green on `main` itself. Nothing is in
flight.** The next code slice, **P32C, is deliberately blocked on real data** (decision E1). What
is actually owed first is **two checks at the keyboard** — see "Immediate next steps".

## Grand master plan / vision

Help a learner hold attention on one thing, keep a study habit alive, and see the work they
actually did. The device is the source of truth — no server, no auth, no sync before v1.0.
`docs/masterplan.md` governs sequencing and product decisions; the stack is governed by
`docs/superpowers/specs/2026-07-27-v3-desktop-stack-change.md`.

Two commitments shape everything and must not be quietly traded away:

- **Privacy line.** The interruption log records the *kind* of event, never which application was
  involved. `detail` is written by nothing. `kind` is a **closed set** in
  `desktop/packages/core/src/data/rules.ts`, asserted at the write (`logSessionEvent`) and at the
  push (`pushSessionEvent`).
- **Honesty rule.** The UI never presents unbuilt capability as real. Placeholder content lives in
  exactly one module and renders inside a `<MockStamp>`; copy never claims something the app
  cannot do.

## Current state — what works right now

The app genuinely runs and does all of this, verified in the built product:

- Subjects with full CRUD (colour, source, archive, soft delete).
- Sessions: start with a **mode prompt** (Normal / Focus; Ultra visible but disabled), pause/resume,
  a one-tap "I got distracted", end. Elapsed time is always derived from timestamps — a clock,
  never a counter.
- **Post-session survey** with a hard interaction budget (≤2 interactions for the common path,
  exactly 1 to dismiss), counted mechanically from real DOM events.
- **Stats**: history rows expanding in place to the real survey and interruption log.
- Crash recovery, one-button backup, and a guard that refuses to open a database whose shape has
  drifted from frozen schema v1.
- **Focused mode (P32A):** choosing Focus makes the window fullscreen + always-on-top +
  display-awake, and closing mid-session costs a decision that is logged either way.
- **The escape log (P32B):** leaving a focused session is recorded as one `app_switch` row per
  *completed* switch-away — written on the way back, with its real duration, never naming the
  application — plus `device_locked` for the lock/unlock pair. Coming back raises a
  one-interaction prompt, and main's writes refresh the renderer through the existing doorbell.

**400 tests** (82 app + 200 core + 122 ui). Smoke is **32 checks**. Eight verification gates, all
green on `main` (re-run after the squash-merge; the only commit since is docs-only).

## Previously completed (earlier sessions)

- **P31A** core ported to TypeScript · **P31B** Electron shell, IPC allowlist, two executables ·
  **P31C** the `ui` package, Modernist theme, seven views, the survey · **P31D** schema-drift guard
  + automated crash-recovery harness.
- **Phase 1/2 parity is COMPLETE and recorded** — the one-hour wall-clock accuracy check (1s error
  against a 2s gate) and the crash kill test were run at the keyboard on 2026-08-10. Do not re-run
  them or treat parity as owed.
- **Phase 3's R1 spike is answered:** Windows 11 grants **no** way to enable Do Not Disturb
  programmatically *and* no way to honestly detect it. Scope narrowed to a settings deep link with
  honest copy. Do not go looking for a DND API again — see
  `docs/superpowers/specs/2026-08-11-phase3-r1-focus-assist-spike.md`.

## Immediate next steps — start here

**`main` is clean and fully verified — nothing is owed in code.** Two things need a human before
P32C, and neither is a coding task:

1. **Confirm the escape log against real Windows, at the keyboard.** The smoke **emits
   `blur`/`focus` and the `powerMonitor` lock pair synthetically**, because a `show: false` window
   never holds OS focus — so the wiring, the write and the render are proven, but *that Windows
   delivers those events at all* is not. Run `npm run start`, start a **Focus** session, alt-tab
   away for a few seconds, come back, lock and unlock the screen (Win+L), then end the session and
   expand the row in Stats. Expect exactly one `Switched away`, one `Screen locked`, and the return
   prompt on the alt-tab only (not on the unlock — that is decision F2).
2. **Settle the one suspicion the independent review could not verify:** whether the
   fullscreen/always-on-top transition at focused-session *start* emits a `blur` of its own. If it
   does, every focused session opens with a phantom `app_switch` row and a "You stepped away"
   prompt. Starting a focused session and watching for an immediate prompt answers it in seconds.
   If it fires, the fix is the mechanism that already exists —
   `EscapeWatcher.expectOwnForegroundChange()`, called where the window state machine restricts.
3. **Then P32C — `idle_timeout`** — but only once step 1 has produced real data. `N` comes from
   that distribution alongside deferred decision D2; guessing it poisons the dataset the decision
   needs.

## Future plans / roadmap

- **P32C — `idle_timeout`**, gated on decision **E1** as above. Detection is one call
  (`powerMonitor.getSystemIdleTime()`); the threshold is the whole difficulty. Note `MIN_AWAY_MS`
  (1s, the switch-away debounce floor) is **deliberately not** `N` — different number, different
  question.
- Then **Phase 4** (topics & mastery) → **Phase 5** (streaks, analytics — this is the phase that
  reads the escape log) → **Phase 6** (goals) → v1.0. `docs/masterplan.md` §7 is the sequence.

## Key decisions & rationale

Standing decisions — do not reverse these without reading the reasoning:

- **Fail open, always** (`docs/focus-enforcement.md` §2.1/§2.3). Enforcement must never trap a
  user. Restriction state is one in-memory boolean, never persisted, so process death releases it.
- **R1: no programmatic Do Not Disturb.** Partner-gated, and the documented reads are blind to a
  manual toggle. The fallback "detect and warn" was cut too — the app must not claim to know a
  state it cannot read.
- **E1: don't guess `idle_timeout`'s `N`.** Ship without it; fix the number from real data.
- **E2: prompts show ELAPSED time, not remaining.** Schema v1 has no planned duration, and an
  invented countdown is worse than an honest number.
- **E4: one row per COMPLETED absence, written on the return.** Mirrors the one-row-per-completed-
  pause law. None while paused (a paused user is expected to leave), none for plain sessions.
- **C1 reactivity**: named, individually-invalidatable resources with an invalidation map that is
  data and is tested per mutation by counting the reads the gateway actually receives.
- **Two executables, chosen at build time**: `nerdyapp.js` (real SQLite) and `nerdyapp-test.js`
  (in-memory fixtures, opens no database). Never an env var — that would put fixture code in the
  product binary.
- **Schema v1 is frozen**; changes are additive-only. P32B needed none at all.

Decided **this session** (P32B), and load-bearing:

- **F1 — `device_locked` is focused-only**, mirroring `app_switch`. One gate, one law. Widening it
  later is a one-line change with no schema consequence. (Note the tension: `focus-enforcement.md`
  §7's preamble argues the log is written in all modes for a plain-mode baseline. Phase 5 will have
  to answer that; it is not answered here.)
- **F2 — the return prompt greets an `app_switch` only**, not an unlock. Returning from a locked
  screen is already a deliberate act; the reflexive alt-tab is what the prompt exists to interrupt.
- **The first return signal wins.** Both `focus` and `unlock-screen` mean "the user is back" and
  Windows does not promise which lands first, so whichever arrives first closes the absence; the
  kind is decided by how the absence *started*. **The earlier rule — each kind closed only by its
  own signal — is WRONG and was reverted by review.** It wedged the watcher whenever a lock arrived
  without its unlock, and swallowed the next real escape whenever focus beat the unlock.
- **The app's own foreground changes are not the user's escapes.** `expectOwnForegroundChange()`
  mutes exactly one departure, and is called before the DND deep link and the backup save dialog.
  Without it, following the app's own "Open Windows settings" advice logged a false escape every
  time — systematically, in an append-only log that is the dataset E1 must be chosen from.
- **`exit_attempt` invalidates nothing** in the push map. That doorbell rings when main has
  *intercepted* a close — before any row exists, and possibly before any ever does.
- **The store subscribes to the gateway at construction**, not by forwarding `onSessionEvent`
  through. Otherwise freshness is conditional on a view having mounted and stayed mounted.

## Open questions & blockers

- **No technical blockers, and nothing in flight.**
- **P32C is blocked on real data, deliberately** (decision E1) — not on code.
- A stray empty `package-lock.json` sits **untracked at the repo root** — delete it by hand
  (deletion has been permission-blocked for the agent). It is exactly the kind of file a
  `git add -A` would sweep in.
- A safety classifier repeatedly fired on this project's ordinary vocabulary (window/session/exit
  language). It never blocked a tool call, but it cost momentum. **Isaac asked that prose avoid
  naming the classifier's category words**; the feature vocabulary itself is fine.

## ⚠️ The lesson this project keeps re-learning

**Every dedicated review has found a real defect — ten slices, ten findings — and the expensive
ones live in the *plan*, not the typing.**

P32B's review found that a rule written in its own plan ("each kind is closed only by its own
signal") wedged the watcher whenever a screen lock arrived without its unlock. It also found **a
test that could not fail for the wedge it was named after** — the harness kept writes failing
forever, so both halves rejected either way — and that the app's own "Open Windows settings" button
logged a false escape every time a user followed its advice.

P32A's review found a genuine safety-rule violation: exit friction had become a *lock*.

Three habits follow, and they are not optional here:

- **Probe every guard red before trusting it**, and confirm the probe failed on the *assertion*,
  not on a build error. Two probes in an earlier session "passed" because the edit never reached
  the code.
- **Ask what change would make a test fail.** If the answer is "none", it is not a test. Four such
  tests have now been caught and rewritten rather than deleted — each carries a comment recording
  what it cannot prove.
- **A hang is the worst failure shape, because it looks like work.** The smoke used to hang instead
  of reporting any failure that occurred after its leave step (it dumped `outerHTML` from a window
  it had just destroyed). Fixed, but the shape recurs — `executeJavaScript` on a torn-down
  webContents never settles.

## Key files, commands & locations

Run everything from `desktop/` unless noted. **`cd` does not change drive in cmd.exe — use `cd /d`.**

| Command | What it does |
|---|---|
| `npm test` | all workspaces — expect **400 passing** (82 app + 200 core + 122 ui) |
| `npm run typecheck` · `npm run lint` | must exit 0 |
| `npm run verify:sqlite` | proves `node:sqlite` works in Electron |
| `cd packages/app && npm run smoke` | product build, real SQLite, throwaway data dir — **32 checks** |
| `cd packages/app && npm run smoke:test` | fixture build, opens no database |
| `cd packages/app && npm run verify:crash` | kills a live session and asserts recovery + fail-open |
| `cd packages/app && npm run verify:builds` | proves no fixture data in the product bundle |
| `cd packages/app && npm run start` / `start:test` | launch the real / fixture app |

> ⚠️ **Close any exclusive-fullscreen application before running `smoke`, `smoke:test` or
> `verify:crash`.** Windows refuses `WS_EX_TOPMOST` to other windows while one holds the
> foreground, so all three fail on exactly one assertion —
> `fullscreen=true topmost=false` — with everything else green. That signature means **check the
> desktop, not the code**. It cost an hour this session before being diagnosed by stashing the
> whole slice and reproducing it on unmodified `main`; closing the game turned all three green.

| Path | Why it matters |
|---|---|
| `docs/superpowers/HANDOFF.md` | **the deep record** — read the top LATEST block |
| `docs/masterplan.md` | sequencing and locked product decisions |
| `docs/focus-enforcement.md` | the safety rules (§2) and the privacy line (§7) |
| `desktop/packages/core/` | domain + data, no Electron; `rules.ts` holds the closed `kind` set |
| `desktop/packages/ui/` | every Vue component; imports no Electron, takes a `Gateway` |
| `desktop/packages/app/` | main, preload, renderer entry; `shared/ipc.ts` is the allowlist |
| `desktop/packages/app/src/main/escape-log.ts` | the absence state machine — its header carries the law and why each rule is what it is |
| `desktop/packages/app/src/main/exit-friction.ts` | the fail-open exit flow — read its header before editing |
| `desktop/packages/app/src/main/focused-mode.ts` | the window state machine, one in-memory boolean |

## Environment / setup notes

- Repo is at **`D:\Projects\nerdv3`** on Windows 11. Node 25, Electron 43.2.0, `gh` authenticated.
- The real database is `%APPDATA%\com.nerdyapp\nerdyapp-v3\nerdyapp.db`. **Never point a smoke or a
  test at it** — the product smoke uses a throwaway `--nerdy-data-dir`, and that flag exists
  because an earlier run wrote junk into real study history.
- **Killing a smoke with `timeout` leaves the Electron process TREE alive.** A stray armed instance
  holds fullscreen, always-on-top and a display-sleep blocker until killed by hand
  (`Get-Process electron` → `Stop-Process -Force`). The crash harness uses `taskkill /F` on the
  tree for exactly this reason.
- **Locked workflow:** plan → branch → implement (TDD) → verify with output seen → PR → squash
  merge → update both handoffs. **The plan goes in `docs/superpowers/plans/` and needs Isaac's
  sign-off before any code is written.** Never pipe a test run through a filter to decide whether
  it passed; capture the exit code.
- **Execution mode is hybrid** (Isaac's standing choice): work inline, with a dedicated independent
  review on the riskiest piece of each slice.
- **Merging is permission-blocked for the agent.** Ask Isaac to squash-merge rather than working
  around it.
