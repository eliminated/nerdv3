# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Current state: pre-scaffold (build iteration V3)

**There is no application code in this repository yet.** Present: `README.md`, an empty
`CHANGELOG.md`, an empty `LICENSE`, `.gitignore`, this file, and four design documents under
`docs/` (`architecture.md`, `data-model.md`, `focus-enforcement.md`, `masterplan.md`).

There are deliberately **no empty placeholder directories** — no `app/`, no `server/`, no
`.github/`. V2 learned that empty placeholders cause real problems: Flutter regenerates
artifacts inside an empty `app/android/`, and a 0-byte `server/app/main.py` was repeatedly
staged by `git add -A`. Create directories when they get real contents.

Consequences when working here:

- No build, lint, test, or run command has been executed **in this iteration**. Anything below
  is **specified intent, not verified behaviour** — with the exception of the "Carried forward
  from V2" section, which is verified.
- The README is the single source of truth for the project. Read it before proposing work.
- Do not assume a file exists because the README's structure diagram lists it — check first.

## Carried forward from V2 (verified, do not rediscover)

V2 reached a working foundation before being restarted for process reasons (see the README's
iteration history). These facts were established by running the code, and they cost real time
to learn. They are the reason V3 should move faster.

**Toolchain, as installed on this machine:** Flutter 3.41.4 / Dart 3.11.1, Visual Studio
Community 2022 17.14 with the C++ workload, Android SDK 36.1.0, `gh` 2.92.0 authenticated.
`flutter doctor` reports no issues. Windows desktop builds work.

**`drift` and `drift_dev` must BOTH be pinned to exactly `2.34.0`** — no caret. At drift
2.34.1+ the `drift3_preview` `GeneratedDatabase` dropped `allSchemaEntities`, which
`drift_dev 2.34.0`'s `verifier_common.dart` calls, so every `drift_dev schema` command fails to
compile. drift_dev's own fix needs analyzer 13 / meta ≥1.18, which Flutter 3.41.4 forbids.
**The `build_runner` path still works at 2.34.2, so green codegen does not prove the schema
tooling is intact.**

**Drift stores `DateTime` as integer epoch seconds by default and reads it back as *local*
time.** Never assert `isUtc` on a round-tripped column — it is `false` even when the stored
instant is correct. Compare instants instead. Corollary: `.toUtc()` on the write side is
documentation of intent, not observable behaviour.

**`ValidationOptions.validateDropped` defaults to `false`**, and drift's `find_differences`
wires the *entity-level* comparison to it while defaulting the *column-level* one to `true`. A
schema-verification test left at defaults therefore catches an added **column** but not an
added **table or index**.

**`git diff --exit-code` only reports tracked paths.** A `schemaVersion` bump makes
`drift_dev schema dump` write a *new* file (`drift_schema_v2.json`), leaving v1 byte-identical,
so a drift guard passes green on an undeclared schema change. Precede the diff with
`git add --intent-to-add`.

**GitHub Actions `pwsh` propagates only the last command's exit code** from a multi-line
`run:` block. A guard written as several commands in one step passes even when an early
command fails. One command per step.

**Never `pumpAndSettle()` while a `CircularProgressIndicator` is on screen** — it animates
forever, so the call times out instead of settling. Use `pump()` + `pump(Duration)` for the
initial frame and `pumpAndSettle` only once data has arrived.

**Riverpod 3.3.2 needs no special handling** for the idioms this project uses: `Provider(create)`
with a positional function, `AsyncValue.when({data, error, loading})`, `Provider.overrideWithValue`,
`Ref.onDispose`, `ProviderContainer()`, `UncontrolledProviderScope`, `FutureProvider`,
`StreamProvider` are all present as written.

**`main()` must call `WidgetsFlutterBinding.ensureInitialized()`** before touching any provider
that reaches `path_provider`, or the app crashes on launch.

**The most expensive V2 lesson:** every defect its reviews found was in the *plan*, not the
implementations — including two tests that could never fail. When writing a test, ask what
change would make it fail; if the answer is "none", it is not a test.

## Commands (unverified — from README, valid only once scaffolded)

```bash
# Client (Flutter)
cd app && flutter pub get
cd app && flutter run
cd app && flutter test
cd app && flutter test test/path/to/file_test.dart      # single test file
cd app && flutter test --plain-name "test description"   # single test by name

# Server (FastAPI)
cd server && pip install -r requirements.txt
cd server && uvicorn app.main:app --reload
cd server && pytest
cd server && pytest tests/path/to/test_file.py::test_name   # single test
```

Prerequisites per README: Flutter 3.x, Python 3.11+, PostgreSQL 16.

Nothing is pinned yet — no `pubspec.yaml`, `requirements.txt`, or CI workflow exists. When scaffolding, create these before writing feature code.

## The stack is not decided

The README's tech-stack table is explicitly marked as recommendations, not final decisions: Flutter/Dart client, Kotlin + C++/Win32 native modules, FastAPI backend, PostgreSQL server-side, SQLite (Drift) on-device, targeting Android and Windows.

**Do not treat this as settled.** The README's own instruction is to decide the stack *before* writing feature code, because Ultra-Focus enforcement constrains the client framework more than any other requirement — picking wrong means a rewrite. If asked to start building, confirm the stack choice first.

## Architecture: what actually drives the design

### Ultra-Focus mode is the constraint that shapes everything

The app's differentiator is hard focus lockdown, and it is a platform-permissions problem more than a coding problem. Capabilities diverge sharply between Android (Do Not Disturb API, screen pinning / kiosk mode, Accessibility Service) and Windows (Focus Assist API, low-level keyboard hooks — fragile; no reliable way to prevent app exit).

Two rules carried from the README:

- **Ship soft enforcement first**: fullscreen + immersive mode with notifications suppressed, a friction screen on exit attempts, and every escape attempt logged to the interruption log. True lockdown lands later as an optional platform-specific module.
- **Avoid Accessibility Service for non-accessibility purposes** — grounds for Play Store rejection. Screen pinning is the safer route.

### The post-session survey is the core signal

Rating focus quality and difficulty after each session is not a side feature. Streak tracking is **quality-weighted, not raw-time-weighted**, and topic evaluation feeds off survey responses. Any design that treats sessions as bare duration records is wrong.

### Offline-first, local-first

On-device storage is the source of truth; full functionality with no connection; sync is opt-in. Session logs and survey responses stay local by default. This is a stated privacy commitment, not just an architectural preference — data must be exportable (CSV/JSON) and deletable.

### Data model spine

`subject → topic → session → survey`, with goals broken into plans and plans divided into sessions. Relational shape was chosen to fit this.

### Feature-first organisation

Inside the client's `lib/`, feature folders (`session/`, `focus/`, `planner/`, `analytics/`, `settings/`) matter more than the layer names (`core/`, `data/`, `domain/`). Keep each feature self-contained.

## Conventions

- **Commits**: [Conventional Commits](https://www.conventionalcommits.org/) — `feat:`, `fix:`, `docs:`, `refactor:`, `test:`. Drives changelog generation.
- **Branching**: GitHub Flow. `main` stays deployable; short-lived branches (`feat/session-timer`, `fix/streak-reset`) merged via squash PR.
- **Changelog**: follows [Keep a Changelog](https://keepachangelog.com/). `CHANGELOG.md` is currently empty.
- **Pre-1.0**: breaking changes in minor versions are expected and acceptable.
- **CI**: lint + test on every push, targeted from v0.1.0.

### Editing README.md requires a changelog entry

`README.md` ends with a "README changelog" table carrying a `<!-- REQUIRED -->` marker. Any change to `README.md` must add or update a row there (version, changes, author/co-author).

### Two version numbers, deliberately distinct

- **Build iteration** = which attempt at building the app this codebase is. Currently **V3** (the third attempt to make NerdyApp functional — *not* a sequel to a shipped product). Increments only on a from-scratch restart.
- **Release version** = SemVer of shipped software. Currently **v0.1.0**, pre-alpha, nothing shipped publicly.

Never conflate these. "V3" in conversation refers to the build iteration.

## Roadmap order

v0.1.0 Foundation (scaffold, schema + migrations, auth, CI) → v0.2.0 Core loop (subjects, session timer, logging) → v0.3.0 Focused mode (soft distraction reduction, post-session survey, interruption log) → v0.4.0 Consistency (quality-weighted streaks, topic planner, goals) → v0.5.0 Insight (analytics, weekly summary, export) → v0.6.0 Ultra-Focus (Android screen pinning, in-app editor/notepad/music, Windows module) → v1.0.0 (onboarding, polish, store listing).

Work should generally follow this order — the foundation items are prerequisites for everything else.

## Open decisions blocking work

Tracked as `TODO` comments in the README:

- Tech stack confirmation (blocks feature code — see above).
- **License is unchosen** and `LICENSE` is empty. README suggests MIT.
- No `CONTRIBUTING.md` yet, though the README links to one.
- V1 post-mortem (period, why it was restarted, lessons carried forward) is unfilled.
- Maintainer name unfilled; contact email is `problemistergrey@gmail.com`, issues at `github.com/eliminated/nerdv3/issues`.
