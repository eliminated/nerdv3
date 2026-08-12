# Session Handoff — NerdyApp (nerdv3) — 2026-08-12

> **New session: read this fully before touching anything.** You are picking up NerdyApp, a
> Windows-first study companion. This file is the orientation layer. The **deep, chronological
> record is `docs/superpowers/HANDOFF.md`** — its top "LATEST" block is authoritative on detail
> and history; this file exists so you know where to start. Read this, then that block, then
> `CLAUDE.md`.

## TL;DR

NerdyApp is an offline-first desktop study timer: you pick a subject, run a session, rate it
afterwards, and the app keeps an honest record of how focused you actually were. It is being
rebuilt in **Electron + Vue 3 + TypeScript** (build iteration **V3**); Phases 0–2 are re-implemented,
merged, and **verified against the real product**. Phase 3 ("Focused mode") is underway: **P32A is
merged**, and **P32B (the escape log) is complete on
[PR #19](https://github.com/eliminated/nerdv3/pull/19), unmerged**. **Your first move: close any
fullscreen application, re-run the three window-dependent gates, then get PR #19 merged.** See the
warning below — three gates are blocked by the desktop, not by the code.

## Grand master plan / vision

Help a learner hold attention on one thing, keep a study habit alive, and see the work they
actually did. The device is the source of truth — no server, no auth, no sync before v1.0.
`docs/masterplan.md` governs sequencing and product decisions; the stack is governed by
`docs/superpowers/specs/2026-07-27-v3-desktop-stack-change.md`.

Two commitments shape everything and must not be quietly traded away:

- **Privacy line.** The interruption log records the *kind* of event, never which application was
  involved. `detail` is written by nothing. `kind` is a **closed set** in
  `desktop/packages/core/src/data/rules.ts`.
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
- **Phase 3 Tier 1 (merged):** choosing Focus makes the window fullscreen + always-on-top +
  display-awake, and closing mid-session costs a decision that is logged either way.
- **The escape log, on PR #19 only:** leaving a focused session is recorded as one `app_switch` row
  per *completed* switch-away — written on the way back, with its real duration, never naming the
  application — plus `device_locked` for the lock/unlock pair. Coming back raises a
  one-interaction prompt, and main's writes refresh the renderer through the existing doorbell.

**400 tests** (82 app + 200 core + 122 ui). Smoke is **32 checks**.

> ### ⚠️ Three gates currently fail for an environmental reason
>
> `smoke`, `smoke:test` and `verify:crash` each fail on **one** assertion —
> `fullscreen=true topmost=false`. **Windows refuses always-on-top to other windows while an
> exclusive-fullscreen application holds the foreground**, and a fullscreen game was running.
> Verified not to be P32B's doing by stashing the whole slice and reproducing it on unmodified
> `main`; all three passed earlier in the same session. **Close any fullscreen app and re-run.**
> The other five gates are green.

## Previously completed (earlier sessions)

- **P31A** core ported to TypeScript · **P31B** Electron shell, IPC allowlist, two executables ·
  **P31C** the `ui` package, Modernist theme, seven views, the survey · **P31D** schema-drift guard
  + automated crash-recovery harness. All merged to `main`.
- **Phase 1/2 parity is COMPLETE and recorded** — the one-hour wall-clock accuracy check (1s error
  against a 2s gate) and the crash kill test were run at the keyboard on 2026-08-10. Do not re-run
  them or treat parity as owed.
- **Phase 3's R1 spike is answered:** Windows 11 grants **no** way to enable Do Not Disturb
  programmatically *and* no way to honestly detect it. Scope narrowed to a settings deep link with
  honest copy. Do not go looking for a DND API again — see
  `docs/superpowers/specs/2026-08-11-phase3-r1-focus-assist-spike.md`.

## Immediate next steps — start here

1. **Close any fullscreen application, then re-run the three window-dependent gates** from
   `desktop/packages/app`: `npm run smoke`, `npm run smoke:test`, `npm run verify:crash`. If the
   always-on-top assertion still fails with nothing fullscreen, that *is* a real regression in
   P32A's window state machine and should be chased. Otherwise it was the desktop.
2. **Get [PR #19](https://github.com/eliminated/nerdv3/pull/19) merged**, then
   `git checkout main && git pull` and delete `feat/p32b-escape-log`. Merging is usually
   permission-blocked for the agent — ask Isaac rather than working around it.
3. **Two things owed at the keyboard**, neither provable headlessly: confirm Windows actually
   delivers `blur`/`focus` and the `powerMonitor` lock pair (the smoke **emits them
   synthetically**, because a `show: false` window never holds OS focus); and check whether the
   fullscreen transition at focused-session start emits a `blur` of its own, which would write a
   phantom `app_switch` row and pop the return prompt the moment a focused session begins.

## Future plans / roadmap

- **P32C — `idle_timeout`**, gated on decision **E1**: the threshold `N` is chosen from the real
  escape data P32A/B produce, alongside deferred decision D2. Not scheduled until that data exists.
  Note `MIN_AWAY_MS` (1s, the switch-away floor) is **deliberately not** `N` — different number,
  different question.
- Then **Phase 4** (topics & mastery) → **Phase 5** (streaks, analytics) → **Phase 6** (goals) →
  v1.0. `docs/masterplan.md` §7 is the sequence.

## Key decisions & rationale

- **Fail open, always** (`docs/focus-enforcement.md` §2.1/§2.3). Enforcement must never trap a
  user. Restriction state is one in-memory boolean, never persisted, so process death releases it.
- **R1: no programmatic Do Not Disturb.** Partner-gated, and the documented reads are blind to a
  manual toggle. The fallback "detect and warn" was cut too — the app must not claim to know a
  state it cannot read.
- **E1: don't guess `idle_timeout`'s `N`.** Ship without it; fix the number from real data.
- **E2: prompts show ELAPSED time, not remaining.** Schema v1 has no planned duration, and an
  invented countdown is worse than an honest number.
- **C1 reactivity**: named, individually-invalidatable resources with an invalidation map that is
  data and is tested per mutation by counting the reads the gateway actually receives.
- **Two executables, chosen at build time**: `nerdyapp.js` (real SQLite) and `nerdyapp-test.js`
  (in-memory fixtures, opens no database). Never an env var — that would put fixture code in the
  product binary.
- **Schema v1 is frozen**; changes are additive-only.

## Open questions & blockers

- **No technical blockers.** PR #18 is green and ready.
- A stray empty `package-lock.json` sits **untracked at the repo root** — delete it by hand
  (deletion has been permission-blocked for the agent). It is exactly the kind of file a
  `git add -A` would sweep in.
- A safety classifier repeatedly fired on this project's ordinary vocabulary (window/session/exit
  language). It never blocked a tool call, but it cost momentum. **Isaac asked that prose avoid
  naming the classifier's category words**; the feature vocabulary itself is fine.

## ⚠️ The lesson this project keeps re-learning

**Every dedicated review has found a real defect — ten slices, ten findings — and the expensive
ones live in the *plan*, not the typing.** P32B's review found that a rule written in its own plan
("each kind is closed only by its own signal") wedged the watcher whenever a screen lock arrived
without its unlock, and swallowed a real escape whenever the focus beat the unlock. It also found
a test that **could not fail** for the wedge it was named after, and that the app's own
"Open Windows settings" button logged a false escape every time a user followed its advice.

P32A's review found a genuine safety-rule violation:
exit friction had become a *lock*. After a renderer crash the window refused every close forever;
Task Manager was the only way out, and the session then returned as `crashed` (unratable), so the
user lost the survey for real study time too. **The plan specified the flag that caused it, and the
test asserting the buggy behaviour was pinning it.**

Two habits follow, and they are not optional here:

- **Probe every guard red before trusting it**, and confirm the probe failed on the *assertion*,
  not on a build error — two probes this session "passed" because the edit never reached the code.
- **Ask what change would make a test fail.** If the answer is "none", it is not a test. Several
  shipped tests were found to be exactly that.

## Key files, commands & locations

Run everything from `desktop/` unless noted. **`cd` does not change drive in cmd.exe — use `cd /d`.**

| Command | What it does |
|---|---|
| `npm test` | all workspaces — expect **400 passing** (82 app + 200 core + 122 ui) |
| `npm run typecheck` · `npm run lint` | must exit 0 |
| `npm run verify:sqlite` | proves `node:sqlite` works in Electron |
| `cd packages/app && npm run smoke` | product build, real SQLite, throwaway data dir — **32 checks**. Close any fullscreen app first, or the always-on-top check fails for reasons that have nothing to do with the code |
| `cd packages/app && npm run smoke:test` | fixture build, opens no database |
| `cd packages/app && npm run verify:crash` | kills a live session and asserts recovery + fail-open |
| `cd packages/app && npm run verify:builds` | proves no fixture data in the product bundle |
| `cd packages/app && npm run start` / `start:test` | launch the real / fixture app |

| Path | Why it matters |
|---|---|
| `docs/superpowers/HANDOFF.md` | **the deep record** — read the top LATEST block |
| `docs/masterplan.md` | sequencing and locked product decisions |
| `docs/focus-enforcement.md` | the safety rules (§2) and the privacy line (§7) |
| `desktop/packages/core/` | domain + data, no Electron; `rules.ts` holds the closed `kind` set |
| `desktop/packages/ui/` | every Vue component; imports no Electron, takes a `Gateway` |
| `desktop/packages/app/` | main, preload, renderer entry; `shared/ipc.ts` is the allowlist |
| `desktop/packages/app/src/main/exit-friction.ts` | the fail-open exit flow — read its header before editing |
| `desktop/packages/app/src/main/escape-log.ts` | the absence state machine — its header carries the law and why the rules are what they are |

## Environment / setup notes

- Repo is at **`D:\Projects\nerdv3`** on Windows 11. Node 25, Electron 43.2.0, `gh` authenticated.
- The real database is `%APPDATA%\com.nerdyapp\nerdyapp-v3\nerdyapp.db`. **Never point a smoke or a
  test at it** — the product smoke uses a throwaway `--nerdy-data-dir`, and that flag exists
  because an earlier run wrote junk into real study history.
- **Locked workflow:** plan → branch → implement (TDD) → verify with output seen → PR → squash
  merge → update `docs/superpowers/HANDOFF.md`. Never pipe a test run through a filter to decide
  whether it passed; capture the exit code.
- **Execution mode is hybrid** (Isaac's standing choice): work inline, with a dedicated independent
  review on the riskiest piece of each slice.
