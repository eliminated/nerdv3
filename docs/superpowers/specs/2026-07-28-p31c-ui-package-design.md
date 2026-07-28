# P31C — the `ui` package: Modernist theme, the seven views, and the survey

**Date:** 2026-07-28 · **Status:** approved by Isaac (chat, 2026-07-28) · **Plan id:** P31C
· **Governed by:** [`2026-07-27-v3-desktop-stack-change.md`](./2026-07-27-v3-desktop-stack-change.md)
(stack + architecture) and [`../../masterplan.md`](../../masterplan.md) (sequencing)
· **Ports:** [`2026-07-26-ui-shell-design.md`](./2026-07-26-ui-shell-design.md) (the Flutter shell this reproduces)

## 0. Naming — the slice scheme is retired

Isaac, 2026-07-28: **the `V3-x` slice names are no longer used.** This slice is **P31C**, and the
one after it is **P31D**. `P<iteration><plan><slice>` was already the plan-version axis of the V3
spec's three-numbers table; there is no second scheme running beside it.

Consequences, applied rather than merely noted:

- The deferred reactivity decision the previous handoff called **`V3-1`** does not exist under any
  scheme in force. It is **decision C1** here, matching how P31B labelled its own decisions
  (B2, B4, B6, B7). Every reference to `V3-1` is retired with it.
- Merged commit subjects (`feat(v3): slice V3-A …`, `slice V3-B …`) and the branch name
  `feat/v4-electron-rewrite` are **published history and are left alone**, the same treatment the
  V4→V3 relabel gave them. The branch dies at merge.

## 1. What this is

The Electron app runs but is undressed: one `App.vue` covering subjects, the session and history,
with CSS that goes exactly as far as legibility. This slice ports the Modernist design and the
seven views from `app-flutter/lib/features/*/presentation/` and `app-flutter/lib/core/theme/`,
introduces the `ui` package V3 spec §3 has been holding a slot for, decides the reactivity
question, and lands the post-session survey with its interaction budget.

It is a **port of a design that was built, reviewed and walked**, not a redesign. Where this
document is silent, `app-flutter` is the answer.

### Decisions taken with Isaac (2026-07-28)

| # | Question | Decision |
|---|---|---|
| 1 | Is `ui` a real workspace package? | **Yes** — `desktop/packages/ui`, per V3 spec §3. |
| 2 | Decision **C1** — reactivity | **Delegated to me** ("Idk"). Answered in §4: a renderer-side resource store with named invalidation. Recorded as my call so it can be overturned cheaply. |
| 3 | How far does the preload allowlist widen? | **Full subject CRUD + `saveSurvey`.** 10 → 13 → 14 channels across the two PRs. |
| 4 | One PR or two? | **Two** — foundation, then the session flow (§3). |

### Non-goals

- **No schema change.** Schema v1 stays frozen; this slice writes nothing the columns do not
  already hold.
- **No timer arithmetic change.** `ActiveSession` and `SessionController` are P31A/P31B code and
  are correct. One additive exception, §4.4.
- **No OS-level focus enforcement**, no custom window chrome, no onboarding, no analytics. Phases
  3, 9, 9 and 5 respectively.
- **No `vue-router`.** The shell is an index into a list of views, exactly as `ShellNav` was; a
  router would buy deep links the app has no use for.
- **No visual regression testing.** jsdom has no layout. Whether the window *looks* right stays a
  manual check owned by Isaac — the same honest limit the V3-B smoke stated.

## 2. What already exists, and must not be re-litigated

The seven carried-over invariants of V3 spec §4 hold unchanged. Restated only where this slice
touches them:

- **Elapsed time is computed from stored timestamps, never accumulated.** The renderer's ticker
  exists to repaint. If it is throttled, missed, or the machine sleeps, the displayed time is
  still right. This is architecture.md §3.4 and it is not negotiable.
- **The interruption log has one writer and cannot express app identity.** No channel added here
  forwards a caller-supplied `kind`, and `detail` is written by nothing.
- **Surveys are insert-only, `focus_rating` mandatory, refused for any session that did not end
  normally.** The dialog does not enforce this — `core` does, and the dialog is tested against
  the real rules.
- **The honesty rule:** every placeholder region renders inside a visible stamp, and the UI never
  claims a capability the app lacks.

## 3. The two PRs

Both merge into `feat/v4-electron-rewrite`. Each leaves a usable app (masterplan L3).

### PR-1 — the `ui` package and the dressed shell

`ui` package with the Modernist theme and bundled Archivo · `MockStamp` · the example-data module
· the shell (collapsible sidebar, seven destinations, status bar) · **the store, decision C1** ·
allowlist **10 → 13** · all seven views · the focus-bar session screen. `App.vue` retires and the
smoke is rewritten against the new DOM.

Start behaves exactly as it does today: it starts a plain session and shows the focus-bar screen.
No mode prompt, no survey. **This is the one deliberate intermediate state in the slice** — it is
the price of splitting, and it is honest, because nothing in PR-1 claims a mode chooser exists.

### PR-2 — the session flow

Mode prompt (Normal and Focus real; Ultra rendered as designed, disabled and stamped) · survey
dialog · allowlist **13 → 14** (`saveSurvey`) · the flow that attaches the survey to *the session
that just ended* · the interaction-counter harness and the budget tests · the smoke extended
through mode → survey.

### Review targets

Isaac's hybrid mode names exactly two pieces for a dedicated independent review pass. The split
puts one in each PR:

| PR | Review target | Why it earns a review |
|---|---|---|
| PR-1 | **Decision C1, reactivity** | It touches every view at once; getting it wrong is a rewrite rather than a fix. |
| PR-2 | **The survey interaction budget** | The only P31C deliverable with a numeric gate, and the Flutter build proved a wrong-mechanism counter is worthless (§7.2). |

## 4. Decision C1 — reactivity

### 4.1 The problem

Drift's `watch*` streams became plain queries in the port, so `App.vue` re-queries subjects,
history and the active session after every mutation. That was the honest answer with no views to
serve. With seven views it is wrong-shaped in both directions: an unmounted view still pays for
every refresh, and a mounted view has no way to learn its data went stale.

### 4.2 The answer

**A renderer-side resource store with named invalidation**, living in `ui/src/data/store.ts` and
talking to an injected `Gateway`.

A resource is a named, lazily-loaded, individually-invalidatable piece of read state:

```ts
interface Resource<T> {
  readonly state: Readonly<Ref<ResourceState<T>>>;  // idle | loading | ready | error
  ensure(): Promise<void>;   // load if never loaded, or if stale
  invalidate(): void;        // reload if live; otherwise mark stale
}
```

Five of them: `subjects`, `archivedSubjects`, `history`, `activeSession`, and a keyed family
`sessionDetail(id)`.

**Liveness rule, chosen for being honest rather than clever:** a resource that has ever been
loaded stays live and reloads on `invalidate()`; one never loaded merely marks itself stale and
loads on first `ensure()`. A subscriber count would be more precise and would be its own bug
surface, for a saving of at most four queries on a local SQLite file. `sessionDetail(id)` is the
exception — it is a `Map` holding only the currently expanded row, evicted on collapse, mirroring
Flutter's `expandedSessionProvider`.

### 4.3 The invalidation map

Every mutation declares what it invalidates. This table is the specification, and §7.1 tests it.

| Mutation | Invalidates | Why exactly this |
|---|---|---|
| `createSubject` | `subjects` | |
| `updateSubject` | `subjects`, `archivedSubjects`, `history` | **History renders the subject NAME.** A rename that left history stale is the subtle one. |
| `setSubjectArchived` | `subjects`, `archivedSubjects` | It moves between the two lists. |
| `deleteSubject` | `subjects`, `archivedSubjects` | Soft delete; history keeps the name, so history is untouched. |
| `startSession` | `activeSession` | |
| `togglePause` | `activeSession` | |
| `endSession` | `activeSession`, `history` | The row appears in history only once it has ended. |
| `logSelfReport` | *nothing* | The new count is the call's return value (§4.4). |
| `saveSurvey` | `sessionDetail(sessionId)` | No history column shows survey state, so invalidating `history` here would be cargo cult. |

**Why this is a real test and not a restatement of itself:** the map is *data*, and the test
counts gateway calls per mutation. An `endSession` that forgets `history` fails because `history`
did not reload. Name the change that makes it fail: deleting any row's entry.

### 4.4 The self-report count

`SessionController.logSelfReport()` returns `Promise<number>` — the count from
`interruptions.countSelfReports` — instead of `Promise<void>`. The channel gains no argument and
no new name.

This is a change to P31B code and is justified twice over. It replaces the Flutter
`watchSelfReportCount` stream with something the invoke-only surface can express; and it makes
the button unfailable-by-omission, which matters because the V3-B smoke recorded that replacing
the handler with `() => Promise.resolve()` kept every unit test, both smokes, typecheck and lint
green. A count read back from the store is not identity, so the privacy line is untouched.

### 4.5 Why not a main → renderer push channel

Every mutation today is renderer-initiated: crash recovery runs before the window exists, and
nothing else in main writes. A `onDataChanged(cb)` listener would therefore ship with **no
producer**, and it would widen the preload from invoke-only to bidirectional a phase early —
a genuinely different security surface, in the file whose entire purpose is being reviewable at a
glance.

The real producer is Phase 3's focus-loss detection, which writes `app_switch` interruptions from
the main process. When it lands, push is one call site into the same `invalidate`. **That is what
makes this not a one-way door**, which was the only reason the decision was worth deferring.

### 4.6 Errors

`IpcError.kind` survives (structured clone collapses subclasses, hence the `kind` field). Each
resource carries its own error state, so a failed history load does not blank the subject list.
Mutations surface failures through a single `notice` ref rendered by the shell — the Modernist
equivalent of the `SnackBar` the Flutter flow used, and the reason a rating is never lost
silently.

## 5. The `ui` package

### 5.1 Layout

```
desktop/packages/ui/
  package.json                 name @nerdyapp/ui, exports ./src/index.ts
  tsconfig.json                extends tsconfig.base.json; DOM lib; Bundler resolution
  vitest.config.ts             environment: jsdom
  src/theme/modernist.css      tokens as CSS custom properties + element base rules
  src/theme/fonts/             Archivo-Regular / -SemiBold / -ExtraBold .ttf (OFL)
  src/data/gateway.ts          the interface views may call
  src/data/store.ts            resources, mutations, the invalidation map
  src/shell/AppShell.vue       sidebar + view switcher + status bar
  src/shell/MockStamp.vue      the honesty stamp
  src/example/example-data.ts  ALL placeholder content, and nowhere else
  src/views/{Today,Schedule,Subjects,Goals,Stats,Library,Settings}View.vue
  src/session/{FocusBar,ModePrompt,SurveyDialog,SubjectDialog}.vue
  test/…
```

### 5.2 The boundary that makes the two builds honest

**`ui` imports Vue and `@nerdyapp/core` types. It never imports Electron and never reads
`window.nerdy`.** It receives a `Gateway`:

```ts
export interface Gateway {
  listSubjects(archived?: boolean): Promise<SubjectRow[]>;
  createSubject(draft: SubjectDraft): Promise<string>;
  updateSubject(id: string, draft: SubjectDraft): Promise<void>;
  setSubjectArchived(id: string, archived: boolean): Promise<void>;
  deleteSubject(id: string): Promise<void>;
  getActiveSession(): Promise<ActiveSessionSnapshot | null>;
  startSession(subjectId: string, mode?: 'plain' | 'focused'): Promise<ActiveSessionSnapshot>;
  togglePause(): Promise<ActiveSessionSnapshot | null>;
  endSession(): Promise<void>;
  logSelfReport(): Promise<number>;
  listHistory(): Promise<HistoryEntry[]>;
  loadSessionDetail(sessionId: string): Promise<SessionDetailView>;
  saveSurvey(a: SurveyDraft): Promise<void>;   // PR-2
  backupDatabase(): Promise<string | null>;
}
```

`NerdyApi` satisfies this structurally, so `app` passes `window.nerdy` and nothing adapts. Tests
pass a gateway backed by `createFixtureRepositories()` — the *real* repository implementation with
the *real* rules, so a component test sees a genuine constraint refusal with a genuine `kind`,
not a hand-written stub that agrees with whatever the component expects.

This is V3 spec §5's "the renderer never learns which one it is talking to", made enforceable.
Guarded, not merely asserted: a test walks every file under `ui/src` and fails on an import of
`electron` or an occurrence of `window.nerdy` in any of them. Name the change that makes it fail:
a view that calls `window.nerdy.listSubjects()` directly instead of taking the gateway.

### 5.3 Two config traps, both of an already-recorded family

1. **ESLint currently lints `.vue` files silently clean.** `eslint.config.js` scopes the
   type-aware block to `files: ['**/*.ts']`, so roughly thirty new components would be unlinted —
   the same unfailable-guard shape as ESLint 9's js/mjs/cjs-only discovery, which is already in
   the gotchas. Fixed with `vue-eslint-parser` and a `**/*.vue` block. **Probed:** a deliberate
   floating promise inside an SFC must be reported.
2. **`@nerdyapp/ui` exports raw `.ts` and `.vue`.** `@nerdyapp/core` had to be excluded from
   `externalizeDepsPlugin` for exactly this reason. The renderer config runs no such plugin, so
   the expectation is that it just bundles — but that is a reading of a config, and this project
   has a standing lesson about those. **Verified by building and launching, not by reading.**

### 5.4 Design language — Modernist tokens → CSS

From the design bundle via `app-flutter/lib/core/theme/modernist.dart`, which is the executable
reference. Tokens become CSS custom properties on `:root`; **no component hard-codes a value.**

| Token | Value | CSS |
|---|---|---|
| Ground | `#F3F2F2` | `--na-ground` |
| Ink | `#201E1D` | `--na-ink` |
| Accent | `#EC3013` | `--na-accent` |
| Accent 700 | `#9E2411` | `--na-accent-700` |
| Surface | `#E9E7E6` | `--na-surface` |
| Rule (major) | 2px ink | `--na-divider-2` |
| Rule (list) | 1px ink @ 18% | `--na-divider-1` |
| Faint ink | ink @ 40–75% | `--na-faint(α)` via `color-mix` |
| Radius | **0 everywhere** | no `border-radius` anywhere; a lint-grade grep guards it |
| Type | Archivo — 400 / 600 / 800 | `@font-face`, bundled TTF |
| Kicker | 10–11px, `letter-spacing: 1.4px`, uppercase, 800 | `.na-kicker` |
| Buttons | labels **flush left**, primary = solid accent fill | `text-align: left` on `.na-btn` |
| Disabled | 45% opacity | |

Marker palette (subject swatches), unchanged: `#EC3013 #E8A13A #E5CE4C #4C8A50 #3E7BB0 #5F5AA8
#A4509B #7A6A5C`.

**`border-radius: 0` is a design invariant, not a default**, so it gets a guard: a test greps
`ui/src` for `border-radius` with a non-zero value and fails. Name the change that makes it fail:
a component styled with `border-radius: 4px`.

## 6. The allowlist, widened twice

Widening is deliberately expensive: each channel must be added to `shared/ipc.ts`, a main
handler, the preload object **and** `ipc-surface.test.ts`, together. That friction is the design.

### PR-1 — 10 → 13

| Channel | Signature | Note |
|---|---|---|
| `updateSubject` | `(id, draft) => void` | new |
| `setSubjectArchived` | `(id, archived) => void` | new |
| `deleteSubject` | `(id) => void` | new — soft delete; history keeps the name |
| `listSubjects` | `(archived?: boolean)` | **widened**, not new. A boolean cannot carry identity, and one channel per boolean would bloat the surface. Coerced `=== true` in the handler. |
| `createSubject` | `(draft)` | **widened** from `(name)` to carry `color` / `source` / `sourceName` |

### PR-2 — 13 → 14

| Channel | Signature |
|---|---|
| `saveSurvey` | `({ sessionId, focusRating, comprehensionRating, difficultyRating, note }) => void` |

### 6.1 New free text crossing IPC, and why the privacy line is untouched

`sourceName` ("Udemy", a course code) and the survey `note` are user-authored free text. They are
**bounded, not trusted**, in `core/src/data/rules.ts` beside `normaliseSubjectName` — which
exists because the boundary previously coerced with `String(...)` and stored a subject literally
named `"undefined"`, and accepted a 50 MB string.

New rules: `normaliseSourceName` (≤200 chars, empty → null), `normaliseSource` (**closed set**:
`self` · `school` · `university` · `course` — the same lesson as `kind`: a field that exists to
constrain meaning gets enumerated, not shape-checked), `normaliseColor` (`#RRGGBB` or null),
`normaliseNote` (≤2000 chars, empty → null). Shared by both bindings, so the fixture refuses
exactly what the product refuses.

**The privacy line is about the `interruptions` table**, and none of these reach it. `logSelfReport`
still takes no argument, no channel forwards a caller-supplied `kind`, and `detail` is written by
nothing. The existing surface test stays as written.

## 7. Tests

### 7.1 The store (PR-1, review target)

- **The invalidation map**, one test per mutation, counting gateway calls. Fails if a row is
  dropped.
- `updateSubject` reloads `history` — separated out because it is the one non-obvious row.
- A resource that has never been loaded does **not** issue a query when invalidated.
- A resource that failed does not blank its neighbours.
- Two concurrent `ensure()` calls issue one query, and an `invalidate()` arriving *during* a load
  does not resolve to the stale result. (The async-ordering family that has bitten this project
  three times; the mirror ordering is written too.)
- `saveSurvey` invalidates that session's detail and **not** history.

### 7.2 The interaction budget (PR-2, review target)

**Mechanism.** A capture-phase counter on `document` for `pointerdown` and `keydown` — the exact
analogue of Flutter's `pointerRouter` global route plus `HardwareKeyboard` handler. Capture phase
so an event inside a teleported dialog still counts, which is the DOM shape of "inside a route
pushed above a wrapper". Driven by `@testing-library/user-event`, which dispatches real event
sequences in jsdom.

**The counter is probed before it is trusted**, in its own test, and the probe must assert the
trap explicitly:

| Probe | Expected |
|---|---|
| `user.click(button)` | +1 — **not 2**; `pointerdown` is counted, `click` is not |
| `user.keyboard('4')` | +1 |
| `wrapper.trigger('click')` | **+0** |
| assigning `input.value` directly | **+0** |
| `reset()` | 0 |

Rows 3 and 4 are the point. They are the web-shaped version of "`tester.enterText` dispatches
neither a pointer nor a key event", and without them someone later simplifies the budget tests to
`.trigger()` and every one of them goes vacuously green while still reading as a strict assertion.
A silently-zero counter makes every budget test pass — V2's exact failure class.

**The budget tests**, ported from `app-flutter/test/features/session/survey_flow_test.dart`:

| Test | Asserts |
|---|---|
| The survey opens on the End click itself | counter attached **before** End; dialog open at count **1**. Pins the LEFT EDGE — without it a required interaction could be pushed outside the window, e.g. a "rate this session?" prompt in front. |
| The common path | rating → Save = **exactly 2**, never "at most"; row written with nulls for the three optional fields |
| Dismissal | Skip = **exactly 1**; the dialog is **unmounted**, not merely hidden (a "really skip?" confirmation would leave it in the tree and cost two while every other assertion stayed green); **no** survey row and **no** interruption row |
| Keyboard | `4` then `Enter` = **exactly 2** |
| A digit typed into the note | does **not** set the rating. `keydown` bubbles from an input to a document handler in the DOM exactly as it did in Flutter, so the same focus gate is needed and this test is what catches its absence. |
| Save without a rating | inert; **no** row. A defaulted `focus_rating` would write neutral sentinel rows that quietly qualify days the user never rated. |
| Double-clicked Save | **exactly one** row, and the shell is not unwound |
| The right session | a decoy session with both a later `started_at` **and** a lexically larger id is present; the survey attaches to the session that just ended |

These run against `createFixtureRepositories()`, so the writes are real and the refusals are real.

### 7.3 Views and shell (PR-1)

Component tests for what is behaviour, not appearance: the sidebar switches views and collapses;
`MockStamp` wraps every region that renders example data (**a test greps for imports of
`example-data.ts` and fails on any that is not inside a stamp** — the grep-the-imports inventory
rule, carried over and made executable); the Subjects grid performs each CRUD operation through
the store; the Stats row expands to a real survey and a real interruption list; crashed sessions
are labelled; a never-rated session says so rather than showing a zero (a `0` there would later
read as a real bad rating).

### 7.4 The smoke

Rewritten in PR-1 against the new DOM and extended in PR-2 through mode → survey. It keeps every
assertion it has: the clock advances, the clock **freezes while paused** (the assertion a tick
counter cannot satisfy), the distraction is read back through the detail expansion, and the
renderer cannot navigate away from its own document. It continues to run against a throwaway
`--nerdy-data-dir`.

### 7.5 What stays manual, and is not claimed here

The one-hour wall-clock accuracy check and the crash-recovery kill test are properties of the
product and are owed against a real build. **They belong to P31D and nothing in this slice
discharges them.** Neither does anything here establish that the window *looks* right.

## 8. Risks

| # | Risk | Handling |
|---|---|---|
| **1** | **The bundled font may be blocked by CSP.** The window loads via `loadFile`, so the document origin is `file://` and `default-src 'self'` governs `font-src`. Whether Chromium admits a sibling `file://` asset under `'self'` is not something to reason about. | **Verified in the built app, with output seen** — the V3-B lesson applied before it bites. Fallbacks in order: an explicit `font-src`, then inlining via `assetsInlineLimit` (which needs `data:` in `font-src`), then a documented system fallback stack. Whatever happens is recorded. |
| **2** | The `ui` workspace package may not resolve or transform through the renderer build. | Verified by building and launching, not by reading the config (§5.3). |
| **3** | jsdom has no layout, so no test here can see a broken layout. | Stated, not mitigated. The visual walkthrough is Isaac's and is listed in P31D. |
| **4** | PR-1 leaves Start with no mode chooser. | Accepted and bounded: it is the split's price, it lasts one PR, and no PR-1 copy claims a chooser exists. |
| **5** | A large port invites transcription drift from `app-flutter`. | The views are ported one at a time against the Dart source, and the copy that carries a *claim* (Tier-1 honesty, "a day with no survey never qualifies", the crashed-session note) is reproduced verbatim — that copy was reviewed for accuracy, not style. |

## 9. Deferred decisions carried, not resolved

Unchanged and still owned by their phases: **U1** gamification · **U2** `subjects.code` /
`weekly_target` columns · **U3** planned-session entity · **U4** custom window chrome · **U5**
cloud UI · **U6** Ultra tiering · **U7** library · **D5** survey backfill (Phase 5) · **D2** the
~10s interruption threshold (Phase 3).

New here: **C2** — whether the sidebar's collapsed state persists across launches. It is a
`localStorage` line, but it is the first piece of UI preference the app would store, and where
preferences live is a Phase 9 question. Ships unpersisted.

## 10. Changelog

| Version | Changes | Author/Co-author |
| ------- | ------- | ---------------- |
| 1.0 | Initial P31C design — naming scheme corrected, `ui` package, decision C1 (reactivity), the two-PR split, allowlist widening, the mechanically-counted survey budget | Claude, Isaac |
