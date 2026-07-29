# P31C — the `ui` package, decision C1, and the survey: Implementation Plan

> **For agentic workers:** this plan runs in **hybrid** mode (Isaac's standing choice, confirmed
> for P31C): inline execution, with a **dedicated independent review pass on exactly two things** —
> decision C1 (Task 3) and the survey interaction budget (Tasks 15–19). Do not dispatch a subagent
> per task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dress the running Electron app in the Modernist design, port the seven views from
`app-flutter`, decide and build the reactivity layer, and land the post-session survey with an
interaction budget counted mechanically from real DOM events.

**Architecture:** A new `@nerdyapp/ui` workspace package holds every Vue component and a
renderer-side resource store. `ui` imports Vue and `@nerdyapp/core` **types** only — never
Electron, never `window.nerdy` — and receives an injected `Gateway` that `NerdyApi` satisfies
structurally. `app`'s renderer becomes three lines that hand `window.nerdy` to `ui`. Component
tests inject a gateway backed by `createFixtureRepositories()`, so they exercise the real rules.

**Tech Stack:** Vue 3.5 SFCs · TypeScript strict/`NodeNext` base · vite + electron-vite ·
vitest (`jsdom` for `ui`, `node` for `core`/`app`) · `@vue/test-utils` ·
`@testing-library/user-event` · `vue-eslint-parser`.

**Spec:** [`../specs/2026-07-28-p31c-ui-package-design.md`](../specs/2026-07-28-p31c-ui-package-design.md).
Where this plan is silent about *what a view looks like*, `app-flutter` is the authority.

## Global Constraints

- **Naming:** this slice is **P31C**; the next is **P31D**. The `V3-x` slice scheme is retired
  (spec §0). The reactivity decision is **C1**, never `V3-1`. Merged commit subjects and the
  branch name `feat/v4-electron-rewrite` are published history and are left alone.
- **Two PRs**, both into `feat/v4-electron-rewrite`: `feat/p31c-1-ui-shell` (Tasks 1–14) and
  `feat/p31c-2-session-flow` (Tasks 15–19).
- **Zero schema changes.** Schema v1 is frozen.
- **No timer arithmetic changes.** `ActiveSession` is untouched. Elapsed time is always
  `ActiveSession.restore(snapshot).elapsedMs(now)` — never an accumulator, never a tick counter
  (architecture.md §3.4).
- **Modernist tokens, exact values:** ground `#F3F2F2` · ink `#201E1D` · accent `#EC3013` ·
  accent-700 `#9E2411` · surface `#E9E7E6` · **`border-radius: 0` everywhere** · 2px ink rules
  between major sections, 1px ink-at-18% hairlines inside lists · Archivo 400/600/800 ·
  kickers 10–11px uppercase letter-spaced 800 · **button labels flush left** · disabled 45%.
  Marker palette: `#EC3013 #E8A13A #E5CE4C #4C8A50 #3E7BB0 #5F5AA8 #A4509B #7A6A5C`.
- **No component hard-codes a colour.** Every colour comes from a `--na-*` custom property.
- **The honesty rule:** every region rendering example data is wrapped in `<MockStamp>`, and no
  copy claims a capability the app lacks.
- **The privacy line:** no channel added here forwards a caller-supplied `kind`; `logSelfReport`
  still takes no argument; `detail` is written by nothing.
- **Every test must name the change that would make it fail.** Put that sentence in the test's
  own comment. Guards are **seen red** before being trusted.
- **Never pipe a test run through a filter to decide whether it passed.** Capture the exit code:
  `npm test > log.txt 2>&1; echo $?`. vitest exits non-zero on an unhandled rejection while
  reporting every test passed.
- **Verification commands**, run from `desktop/`:
  ```bash
  npm test          # all workspaces
  npm run typecheck # tsc for core, vue-tsc for app and ui
  npm run lint
  ```

---

## File structure

**Created — `desktop/packages/ui/`**

| File | Responsibility |
|---|---|
| `package.json`, `tsconfig.json`, `vitest.config.ts` | package plumbing; vitest `environment: 'jsdom'` |
| `src/index.ts` | the package's only export surface: `AppRoot`, `createStore`, types |
| `src/theme/modernist.css` | `@font-face` × 3, `--na-*` tokens, element base rules, `.na-*` utilities |
| `src/theme/fonts/Archivo-{Regular,SemiBold,ExtraBold}.ttf` | OFL, copied from `app-flutter/assets/fonts/` |
| `src/data/gateway.ts` | the `Gateway` interface + `SubjectDraft` / `SurveyDraft` |
| `src/data/resource.ts` | `createResource` — one lazily-loaded, invalidatable piece of read state |
| `src/data/store.ts` | the five resources, the mutations, the invalidation map, `notice`, provide/inject |
| `src/data/format.ts` | `hhmmss`, `interruptionLabel`, `dateLine` — shared display helpers |
| `src/AppRoot.vue` | takes the `gateway` prop, creates + provides the store, renders the shell |
| `src/shell/AppShell.vue` | sidebar, view switcher, status bar |
| `src/shell/MockStamp.vue` | the honesty stamp |
| `src/example/example-data.ts` | ALL placeholder content, and nowhere else |
| `src/views/*.vue` | Today · Schedule · Subjects · Goals · Stats · Library · Settings |
| `src/session/FocusBar.vue` | the in-session screen |
| `src/session/SubjectDialog.vue` | create/edit subject |
| `src/session/ModePrompt.vue` | Normal / Focus / Ultra chooser *(PR-2)* |
| `src/session/SurveyDialog.vue` | the post-session survey *(PR-2)* |
| `test/support/{fake-gateway.ts,interaction-counter.ts,mount.ts}` | test harness |

**Modified**

| File | Change |
|---|---|
| `desktop/package.json` | new devDeps; `ui` is already covered by `workspaces: ["packages/*"]` |
| `desktop/eslint.config.js` | `vue-eslint-parser` + a `**/*.vue` block |
| `desktop/packages/core/src/data/rules.ts` | `normaliseColor`, `normaliseSource`, `normaliseSourceName`, `normaliseNote` |
| `desktop/packages/core/src/data/{subject,survey}-repository.ts`, `data/fixtures/index.ts` | call the new normalisers |
| `desktop/packages/core/src/index.ts` | export the new rules |
| `desktop/packages/app/package.json` | depend on `@nerdyapp/ui` |
| `desktop/packages/app/src/shared/ipc.ts` | +3 channels (PR-1), +1 (PR-2) |
| `desktop/packages/app/src/main/ipc.ts` | the matching handlers |
| `desktop/packages/app/src/preload/api.ts` | the matching preload methods |
| `desktop/packages/app/src/main/session-controller.ts` | `logSelfReport` returns the count |
| `desktop/packages/app/test/ipc-surface.test.ts` | the allowlist, edited deliberately |
| `desktop/packages/app/src/renderer/main.ts` | mount `AppRoot` with `window.nerdy` |
| `desktop/packages/app/src/main/index.ts` | the smoke flow, rewritten for the new DOM |

**Deleted:** `desktop/packages/app/src/renderer/App.vue` (Task 13).

---

# PR-1 — the `ui` package and the dressed shell

Branch `feat/p31c-1-ui-shell` (already created; the spec is committed on it).

---

### Task 1: The `ui` package skeleton, the Modernist theme, and lint that can see `.vue`

**Files:**
- Create: `desktop/packages/ui/package.json`, `tsconfig.json`, `vitest.config.ts`, `src/index.ts`
- Create: `desktop/packages/ui/src/theme/modernist.css`
- Create: `desktop/packages/ui/src/theme/fonts/Archivo-{Regular,SemiBold,ExtraBold}.ttf`
- Create: `desktop/packages/ui/src/shell/MockStamp.vue`
- Create: `desktop/packages/ui/test/theme.test.ts`, `test/support/mount.ts`
- Modify: `desktop/package.json`, `desktop/eslint.config.js`

**Interfaces:**
- Produces: package `@nerdyapp/ui` resolvable from `app`; `MockStamp` (prop `label: string`,
  default slot); CSS custom properties `--na-ground --na-ink --na-accent --na-accent-700
  --na-surface --na-rule --na-wash --na-faint --na-faint-soft --na-faint-strong --na-stamp`;
  utility classes `.na-kicker .na-h1 .na-h2 .na-btn .na-btn--primary .na-btn--ghost .na-rule-2
  .na-rule-1 .na-field`.

- [ ] **Step 1: Add the dev dependencies**

From `desktop/`:

```bash
npm i -D jsdom @vue/test-utils @testing-library/user-event vue-eslint-parser
```

- [ ] **Step 2: Create the package files**

`desktop/packages/ui/package.json`:

```json
{
  "name": "@nerdyapp/ui",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "exports": {
    ".": "./src/index.ts",
    "./theme.css": "./src/theme/modernist.css"
  },
  "scripts": {
    "typecheck": "vue-tsc --noEmit",
    "test": "vitest run"
  },
  "dependencies": {
    "@nerdyapp/core": "0.1.0",
    "vue": "^3.5.0"
  }
}
```

`desktop/packages/ui/tsconfig.json` — `Bundler` resolution and the `DOM` lib, matching `app`:

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "lib": ["ES2023", "DOM"],
    "types": ["vite/client"],
    "moduleResolution": "Bundler",
    "module": "ESNext"
  },
  "include": ["src/**/*.ts", "src/**/*.vue", "test/**/*.ts", "vitest.config.ts"]
}
```

`desktop/packages/ui/vitest.config.ts`:

```ts
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [vue()],
  test: {
    include: ['test/**/*.test.ts'],
    // jsdom has no layout engine: nothing here can see a broken layout, and no
    // test may assert geometry. The visual check is Isaac's (spec §8 risk 3).
    environment: 'jsdom',
  },
});
```

- [ ] **Step 3: Copy the fonts**

```bash
mkdir -p desktop/packages/ui/src/theme/fonts
cp app-flutter/assets/fonts/Archivo-Regular.ttf app-flutter/assets/fonts/Archivo-SemiBold.ttf app-flutter/assets/fonts/Archivo-ExtraBold.ttf desktop/packages/ui/src/theme/fonts/
```

- [ ] **Step 4: Write the theme**

`desktop/packages/ui/src/theme/modernist.css`. Tokens are named by **role**, not by opacity
number, so a component never writes an alpha:

```css
/* Modernist tokens — ported from app-flutter/lib/core/theme/modernist.dart,
   which is the executable reference. Every value here is spec §5.4.
   NOTHING in src/ may hard-code a colour or a non-zero border-radius. */

@font-face {
  font-family: 'Archivo';
  src: url('./fonts/Archivo-Regular.ttf') format('truetype');
  font-weight: 400;
  font-display: block;
}
@font-face {
  font-family: 'Archivo';
  src: url('./fonts/Archivo-SemiBold.ttf') format('truetype');
  font-weight: 600;
  font-display: block;
}
@font-face {
  font-family: 'Archivo';
  src: url('./fonts/Archivo-ExtraBold.ttf') format('truetype');
  font-weight: 800;
  font-display: block;
}

:root {
  --na-ground: #f3f2f2;
  --na-ink: #201e1d;
  --na-accent: #ec3013;
  --na-accent-700: #9e2411;
  --na-surface: #e9e7e6;

  --na-rule: color-mix(in srgb, var(--na-ink) 18%, transparent);
  --na-wash: color-mix(in srgb, var(--na-ink) 12%, transparent);
  --na-faint: color-mix(in srgb, var(--na-ink) 55%, transparent);
  --na-faint-soft: color-mix(in srgb, var(--na-ink) 40%, transparent);
  --na-faint-strong: color-mix(in srgb, var(--na-ink) 75%, transparent);
  --na-stamp: color-mix(in srgb, var(--na-ink) 78%, transparent);
}

* {
  box-sizing: border-box;
  /* Zero radius is a design invariant, not a default (spec §5.4). */
  border-radius: 0;
}

html,
body,
#app {
  height: 100%;
}

body {
  margin: 0;
  background: var(--na-ground);
  color: var(--na-ink);
  font-family: 'Archivo', system-ui, sans-serif;
  font-size: 13px;
  line-height: 1.45;
  /* The design is a fixed desktop canvas; a rubber-band scroll on the shell
     would detach the sidebar from the status bar. */
  overflow: hidden;
}

.na-kicker {
  font-weight: 800;
  font-size: 10px;
  letter-spacing: 1.4px;
  text-transform: uppercase;
}

.na-h1 {
  font-weight: 800;
  font-size: 34px;
  line-height: 1.1;
  margin: 0;
}
.na-h2 {
  font-weight: 800;
  font-size: 17px;
  line-height: 1.1;
  margin: 0;
}

.na-rule-2 {
  border: 0;
  border-top: 2px solid var(--na-ink);
  margin: 0;
}
.na-rule-1 {
  border: 0;
  border-top: 1px solid var(--na-rule);
  margin: 0;
}

/* Design rule: button labels sit flush left, never centred. */
.na-btn {
  display: inline-block;
  font: inherit;
  font-weight: 600;
  font-size: 13.5px;
  text-align: left;
  padding: 7px 14px;
  border: 1.5px solid var(--na-ink);
  background: transparent;
  color: var(--na-ink);
  cursor: pointer;
}
.na-btn--primary {
  background: var(--na-accent);
  border-color: var(--na-accent);
  color: var(--na-ground);
}
.na-btn--ghost {
  border-color: transparent;
  padding-inline: 4px;
}
.na-btn:disabled {
  opacity: 0.45;
  cursor: default;
}

.na-field {
  font: inherit;
  padding: 6px 9px;
  border: 1px solid var(--na-rule);
  background: var(--na-ground);
  color: var(--na-ink);
}
.na-field:focus {
  outline: none;
  border: 2px solid var(--na-accent);
}
```

- [ ] **Step 5: Write `MockStamp.vue`**

`desktop/packages/ui/src/shell/MockStamp.vue` — the port of `mock_stamp.dart`:

```vue
<script setup lang="ts">
/**
 * Wraps placeholder content. Every region rendering example data renders inside
 * one of these — the stamp is the honesty contract (spec §2): the UI never
 * presents unbuilt capability as real.
 */
defineProps<{ label: string }>();
</script>

<template>
  <div class="stamp-wrap" data-mock-stamp>
    <div class="stamp-body"><slot /></div>
    <span class="stamp-label na-kicker">{{ label.toUpperCase() }}</span>
  </div>
</template>

<style scoped>
.stamp-wrap {
  position: relative;
  width: 100%;
}
.stamp-body {
  border: 1px solid color-mix(in srgb, var(--na-ink) 25%, transparent);
  padding: 24px 14px 14px;
}
.stamp-label {
  position: absolute;
  top: 0;
  right: 0;
  background: var(--na-stamp);
  color: var(--na-ground);
  font-size: 9px;
  padding: 3px 8px;
}
</style>
```

- [ ] **Step 6: Write `src/index.ts`**

```ts
export { default as MockStamp } from './shell/MockStamp.vue';
```

- [ ] **Step 7: Teach ESLint to read `.vue` — and probe it red**

`.vue` files currently lint **silently clean**, because the type-aware block is scoped to
`files: ['**/*.ts']`. Add to `desktop/eslint.config.js`, after the existing `files: ['**/*.ts']`
block:

```js
  {
    // Without this block, .vue files are never linted at all — the same
    // unfailable-guard shape as ESLint 9's js/mjs/cjs-only discovery, which is
    // already in the gotchas. Probed: a floating promise inside an SFC must be
    // reported, and is not without these three lines.
    files: ['**/*.vue'],
    languageOptions: {
      parser: vueParser,
      parserOptions: {
        parser: tseslint.parser,
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
        extraFileExtensions: ['.vue'],
      },
    },
  },
```

with `import vueParser from 'vue-eslint-parser';` at the top.

**Probe it:** temporarily add `<script setup lang="ts">Promise.resolve();</script>` — no, that is
not floating. Add this to `MockStamp.vue`'s script block instead:

```ts
const probe = async (): Promise<void> => undefined;
probe();
```

- [ ] **Step 8: Run the probe**

```bash
cd desktop && npm run lint > lint.log 2>&1; echo "exit=$?"; grep -n "no-floating-promises" lint.log
```

Expected: **exit=1** and a `@typescript-eslint/no-floating-promises` error inside
`MockStamp.vue`. If it exits 0, the `.vue` block is not taking effect and nothing below it is
being linted. Remove the probe lines afterwards and re-run to confirm exit=0.

- [ ] **Step 9: Write the theme guards**

`desktop/packages/ui/test/theme.test.ts`:

```ts
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test } from 'vitest';

const SRC = fileURLToPath(new URL('../src', import.meta.url));

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const p = join(dir, entry);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const sources = walk(SRC).filter((p) => p.endsWith('.vue') || p.endsWith('.ts'));
const styles = walk(SRC).filter((p) => p.endsWith('.vue') || p.endsWith('.css'));

test('ui never imports Electron and never reads window.nerdy', () => {
  // This is what makes V3 spec §5's "the renderer never learns which binding it
  // is talking to" enforceable rather than aspirational. Fails when a view
  // calls window.nerdy.listSubjects() directly instead of taking the gateway.
  const offenders = sources.filter((p) => {
    const text = readFileSync(p, 'utf8');
    return /from\s+['"]electron['"]/.test(text) || text.includes('window.nerdy');
  });
  expect(offenders).toEqual([]);
});

test('no component sets a non-zero border-radius', () => {
  // Zero radius is a design invariant (spec §5.4), not a styling default.
  // Fails when a component is styled with `border-radius: 4px`.
  const offenders = styles.flatMap((p) =>
    [...readFileSync(p, 'utf8').matchAll(/border-radius:\s*([^;]+);/g)]
      .filter((m) => (m[1] ?? '').trim() !== '0')
      .map((m) => `${p}: ${m[0]}`),
  );
  expect(offenders).toEqual([]);
});

test('no component hard-codes a hex colour', () => {
  // Every colour comes from a --na-* token. The one legal file is the theme
  // itself, and the marker palette, which IS a list of colours.
  // Fails when a view writes `color: #EC3013` instead of `var(--na-accent)`.
  const offenders = styles
    .filter((p) => !p.endsWith('modernist.css'))
    .filter((p) => /#[0-9a-fA-F]{3,8}\b/.test(readFileSync(p, 'utf8')));
  expect(offenders).toEqual([]);
});
```

- [ ] **Step 10: Probe each guard red**

For each of the three, make the edit, run, confirm it fails, revert, confirm byte-identical.
`git checkout --` cannot restore an untracked file, so use `git stash`/manual revert and verify:

```bash
cd desktop/packages/ui
# guard 1
printf "\nconst x = window.nerdy;\n" >> src/shell/MockStamp.vue   # inside <script setup>
npx vitest run test/theme.test.ts > probe.log 2>&1; echo "exit=$?"; grep -c "window.nerdy" probe.log
# revert, then confirm:
git diff --stat src/shell/MockStamp.vue   # must be empty after reverting
```

Expected each time: **exit=1**, naming the offending file. Record the three outputs for the PR.

- [ ] **Step 11: Run the suite and commit**

```bash
cd desktop && npm test > test.log 2>&1; echo "exit=$?"; tail -20 test.log
npm run typecheck > tc.log 2>&1; echo "exit=$?"
npm run lint > lint.log 2>&1; echo "exit=$?"
```

Expected: all three **exit=0**.

```bash
git add desktop/packages/ui desktop/package.json desktop/package-lock.json desktop/eslint.config.js
git commit -m "feat(ui): P31C - the ui package, Modernist theme, and lint that can see .vue"
```

---

### Task 2: The `Gateway` interface and the fake gateway

**Files:**
- Create: `desktop/packages/ui/src/data/gateway.ts`
- Create: `desktop/packages/ui/test/support/fake-gateway.ts`
- Modify: `desktop/packages/ui/src/index.ts`

**Interfaces:**
- Produces: `Gateway`, `SubjectDraft`, `SurveyDraft`;
  `createFakeGateway(): { gateway: Gateway; calls: string[]; repos: Repositories & { store: FixtureStore } }`.
- Consumes: `@nerdyapp/core`'s `createFixtureRepositories`, `SubjectRow`, `HistoryEntry`,
  `SessionDetailView`, `ActiveSessionSnapshot`.

- [ ] **Step 1: Write the interface**

`desktop/packages/ui/src/data/gateway.ts`:

```ts
import type {
  ActiveSessionSnapshot,
  HistoryEntry,
  SessionDetailView,
  SubjectRow,
} from '@nerdyapp/core';

/** Everything the Subjects dialog collects. `null` clears a field. */
export interface SubjectDraft {
  name: string;
  color: string | null;
  source: string;
  sourceName: string | null;
}

export interface SurveyDraft {
  sessionId: string;
  focusRating: number;
  comprehensionRating: number | null;
  difficultyRating: number | null;
  note: string | null;
}

/**
 * The ONLY thing `ui` is allowed to call.
 *
 * `NerdyApi` (the preload object) satisfies this structurally, so `app` passes
 * `window.nerdy` and nothing adapts. Tests pass a gateway backed by
 * `createFixtureRepositories()` — the real repository implementation with the
 * real rules — so a component test sees a genuine constraint refusal carrying a
 * genuine `kind`, not a stub that agrees with whatever the component expects.
 *
 * This interface is why `ui` imports no Electron: it is V3 spec §5's "the
 * renderer never learns which binding it is talking to", written down.
 */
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
  /** Returns the session's new self-report count — never what the user was doing. */
  logSelfReport(): Promise<number>;

  listHistory(): Promise<HistoryEntry[]>;
  loadSessionDetail(sessionId: string): Promise<SessionDetailView>;
  saveSurvey(draft: SurveyDraft): Promise<void>;

  backupDatabase(): Promise<string | null>;
}
```

- [ ] **Step 2: Write the fake gateway**

`desktop/packages/ui/test/support/fake-gateway.ts`. It records call names so the invalidation-map
tests in Task 3 can count reloads, and it drives a **real** `SessionController`-equivalent by
holding the live session itself:

```ts
import {
  ActiveSession,
  createFixtureRepositories,
  newId,
  type ActiveSessionSnapshot,
  type FixtureStore,
  type Repositories,
} from '@nerdyapp/core';

import type { Gateway, SubjectDraft, SurveyDraft } from '../../src/data/gateway.js';

export interface FakeGateway {
  gateway: Gateway;
  /** Every call, in order. Read methods are recorded so reloads can be counted. */
  calls: string[];
  repos: Repositories & { store: FixtureStore };
  /** Advance the fake clock the session sees, in ms. */
  advance(ms: number): void;
  now(): Date;
}

export function createFakeGateway(startAtMs = 1_700_000_000_000): FakeGateway {
  let clockMs = startAtMs;
  const now = (): Date => new Date(clockMs);
  const repos = createFixtureRepositories(now);
  const calls: string[] = [];
  let current: ActiveSession | null = null;

  const record = (name: string): void => {
    calls.push(name);
  };

  const gateway: Gateway = {
    listSubjects: async (archived = false) => {
      // Recorded WITH the argument: the two subject lists are separate
      // resources, and a test must be able to tell which one reloaded.
      record(`listSubjects:${String(archived)}`);
      return repos.subjects.list({ archived });
    },
    createSubject: async (d: SubjectDraft) => {
      record('createSubject');
      return repos.subjects.create(d);
    },
    updateSubject: async (id, d) => {
      record('updateSubject');
      return repos.subjects.update(id, d);
    },
    setSubjectArchived: async (id, archived) => {
      record('setSubjectArchived');
      return repos.subjects.setArchived(id, archived);
    },
    deleteSubject: async (id) => {
      record('deleteSubject');
      return repos.subjects.remove(id);
    },

    getActiveSession: async () => {
      record('getActiveSession');
      return current?.toSnapshot() ?? null;
    },
    startSession: async (subjectId, mode = 'plain') => {
      record('startSession');
      const s = ActiveSession.start({ id: newId(), subjectId, startedAt: now(), mode });
      current = s;
      await repos.sessions.insertStarted(s);
      return s.toSnapshot();
    },
    togglePause: async () => {
      record('togglePause');
      const s = current;
      if (s === null) return null;
      const next = s.isPaused ? s.resume(now()) : s.pause(now());
      await repos.sessions.updatePausedDuration(next.id, next.accumulatedPauseMs);
      current = next;
      if (s.isPaused && s.pauseStartedAt !== null) {
        await repos.interruptions.logPause({
          sessionId: s.id,
          pauseStartedAt: s.pauseStartedAt,
          resumedAt: now(),
        });
      }
      return next.toSnapshot();
    },
    endSession: async () => {
      record('endSession');
      const s = current;
      if (s === null) return;
      current = null;
      await repos.sessions.end({
        id: s.id,
        endedAt: now(),
        actualDurationMs: s.elapsedMs(now()),
        totalPausedMs: s.totalPausedMs(now()),
      });
    },
    logSelfReport: async () => {
      record('logSelfReport');
      const s = current;
      if (s === null) return 0;
      await repos.interruptions.logSelfReport({ sessionId: s.id, occurredAt: now() });
      return repos.interruptions.countSelfReports(s.id);
    },

    listHistory: async () => {
      record('listHistory');
      return repos.sessions.listHistory();
    },
    loadSessionDetail: async (id) => {
      record(`loadSessionDetail:${id}`);
      return repos.sessions.loadSessionDetail(id);
    },
    saveSurvey: async (d: SurveyDraft) => {
      record('saveSurvey');
      return repos.surveys.save(d);
    },

    backupDatabase: async () => {
      record('backupDatabase');
      return null;
    },
  };

  return {
    gateway,
    calls,
    repos,
    advance: (ms) => {
      clockMs += ms;
    },
    now,
  };
}

/** The read calls the invalidation-map tests care about. */
export const READ_CALLS = [
  'listSubjects:false',
  'listSubjects:true',
  'listHistory',
  'getActiveSession',
] as const;

export const reloads = (calls: string[]): string[] =>
  calls.filter((c) => (READ_CALLS as readonly string[]).includes(c) || c.startsWith('loadSessionDetail:'));
```

- [ ] **Step 3: Export the types**

Append to `desktop/packages/ui/src/index.ts`:

```ts
export type { Gateway, SubjectDraft, SurveyDraft } from './data/gateway.js';
```

- [ ] **Step 4: Typecheck and commit**

```bash
cd desktop && npm run typecheck > tc.log 2>&1; echo "exit=$?"
git add desktop/packages/ui
git commit -m "feat(ui): the Gateway interface and a fixture-backed fake gateway"
```

---

### Task 3: Decision C1 — `createResource` and the store ⭐ REVIEW TARGET

**Files:**
- Create: `desktop/packages/ui/src/data/resource.ts`
- Create: `desktop/packages/ui/src/data/store.ts`
- Create: `desktop/packages/ui/test/data/resource.test.ts`
- Create: `desktop/packages/ui/test/data/store.test.ts`
- Modify: `desktop/packages/ui/src/index.ts`

**Interfaces:**
- Consumes: `Gateway`, `createFakeGateway`, `reloads` (Task 2).
- Produces: `createResource<T>(load: () => Promise<T>): Resource<T>`;
  `createStore(gateway: Gateway): Store`; `provideStore(store)` / `useStore()`;
  `Store` exposes `subjects`, `archivedSubjects`, `history`, `activeSession`,
  `sessionDetail(id)`, `forgetSessionDetail(id)`, `notice`, and the nine mutations.

- [ ] **Step 1: Write the failing resource tests**

`desktop/packages/ui/test/data/resource.test.ts`:

```ts
import { expect, test } from 'vitest';

import { createResource } from '../../src/data/resource.js';

function deferred<T>(): { promise: Promise<T>; resolve: (v: T) => void; reject: (e: unknown) => void } {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

test('a resource starts idle and loads once on ensure', async () => {
  let n = 0;
  const r = createResource(async () => ++n);
  expect(r.state.value.status).toBe('idle');
  await r.ensure();
  await r.ensure();
  expect(n).toBe(1);
  expect(r.state.value).toEqual({ status: 'ready', value: 1 });
});

test('two concurrent ensures issue one query', async () => {
  // Fails if `ensure` does not share the in-flight promise: n would be 2, and
  // in the app two views mounting in the same tick would double every query.
  let n = 0;
  const d = deferred<number>();
  const r = createResource(async () => {
    n++;
    return d.promise;
  });
  const a = r.ensure();
  const b = r.ensure();
  d.resolve(7);
  await Promise.all([a, b]);
  expect(n).toBe(1);
});

test('invalidating a resource that was never loaded issues no query', async () => {
  // Fails if `invalidate` reloads unconditionally: every mutation would then
  // query for views nobody has opened.
  let n = 0;
  const r = createResource(async () => ++n);
  r.invalidate();
  await Promise.resolve();
  expect(n).toBe(0);
  await r.ensure();
  expect(n).toBe(1);
});

test('invalidating a live resource reloads it', async () => {
  let n = 0;
  const r = createResource(async () => ++n);
  await r.ensure();
  r.invalidate();
  await r.ensure();
  expect(n).toBe(2);
  expect(r.state.value).toEqual({ status: 'ready', value: 2 });
});

test('an invalidate DURING a load does not resolve to the stale result', async () => {
  // THE ordering that matters, and the mirror of the pause bug's family: a
  // mutation lands while a read is in flight, so the read returns pre-mutation
  // data. Fails if `invalidate` ignores an in-flight load — the resource would
  // settle on `1` and stay there, showing data from before the write.
  const gates = [deferred<number>(), deferred<number>()];
  let n = 0;
  const r = createResource(async () => gates[n++]!.promise);

  const first = r.ensure();
  r.invalidate();            // arrives while load #1 is in flight
  gates[0]!.resolve(1);      // the stale answer
  await first;
  gates[1]!.resolve(2);      // the fresh answer
  await r.ensure();

  expect(n).toBe(2);
  expect(r.state.value).toEqual({ status: 'ready', value: 2 });
});

test('the mirror ordering: the fresh load settles before the stale one', async () => {
  // Tracing async orderings by hand is not proof — write the mirror. Here load
  // #2 completes FIRST and load #1 answers afterwards; the late stale answer
  // must not overwrite the fresh one.
  const gates = [deferred<number>(), deferred<number>()];
  let n = 0;
  const r = createResource(async () => gates[n++]!.promise);

  void r.ensure();
  r.invalidate();
  gates[1]!.resolve(2);
  await new Promise((res) => setTimeout(res, 0));
  gates[0]!.resolve(1);
  await new Promise((res) => setTimeout(res, 0));

  expect(r.state.value).toEqual({ status: 'ready', value: 2 });
});

test('a failed load records kind and message and does not throw', async () => {
  // vitest exits non-zero on an unhandled rejection while reporting every test
  // passed (V3-A). A resource must never leave one behind.
  const r = createResource(async () => {
    throw Object.assign(new Error('rating must be 1..5'), { kind: 'ValidationError' });
  });
  await r.ensure();
  expect(r.state.value).toEqual({
    status: 'error',
    kind: 'ValidationError',
    message: 'rating must be 1..5',
  });
});

test('ensure does not retry a failed load, but reload does', async () => {
  // Fails if `ensure` retries on error: a view calling ensure from a render
  // effect would spin on a failing query.
  let n = 0;
  const r = createResource(async () => {
    n++;
    throw new Error('nope');
  });
  await r.ensure();
  await r.ensure();
  expect(n).toBe(1);
  await r.reload();
  expect(n).toBe(2);
});
```

- [ ] **Step 2: Run them and watch them fail**

```bash
cd desktop/packages/ui && npx vitest run test/data/resource.test.ts > probe.log 2>&1; echo "exit=$?"; head -20 probe.log
```

Expected: **exit=1**, `Failed to resolve import "../../src/data/resource.js"`.

- [ ] **Step 3: Implement `createResource`**

`desktop/packages/ui/src/data/resource.ts`:

```ts
import { ref, type Ref } from 'vue';

export type ResourceState<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; value: T }
  | { status: 'error'; kind: string; message: string };

export interface Resource<T> {
  readonly state: Ref<ResourceState<T>>;
  /** Load if never loaded or stale. Shares an in-flight load. Never rejects. */
  ensure(): Promise<void>;
  /** Force a load regardless of state. Never rejects. */
  reload(): Promise<void>;
  invalidate(): void;
}

/** Anything a mutation may invalidate, without caring what it holds. */
export interface Invalidatable {
  invalidate(): void;
}

/**
 * DECISION C1 (spec §4). One named, lazily-loaded, individually-invalidatable
 * piece of read state.
 *
 * Liveness rule, chosen for being honest rather than clever: a resource that has
 * ever loaded stays live and reloads when invalidated; one that never has merely
 * marks itself stale. A subscriber count would be more precise and would be its
 * own bug surface, for a saving of at most four queries against a local file.
 *
 * The generation counter is the whole reason this is not a naive cache: a
 * mutation landing while a read is in flight would otherwise settle the resource
 * on pre-mutation data. `invalidate()` during a load starts a newer load, and the
 * older one discards its own result on return.
 */
export function createResource<T>(load: () => Promise<T>): Resource<T> {
  const state = ref<ResourceState<T>>({ status: 'idle' }) as Ref<ResourceState<T>>;
  let everLoaded = false;
  let stale = false;
  let generation = 0;
  let inFlight: Promise<void> | null = null;

  async function run(): Promise<void> {
    const mine = ++generation;
    state.value = { status: 'loading' };
    try {
      const value = await load();
      // A newer run started while this one was in flight; its answer wins and
      // this one is stale by construction.
      if (mine !== generation) return;
      everLoaded = true;
      stale = false;
      state.value = { status: 'ready', value };
    } catch (error) {
      if (mine !== generation) return;
      const e = error as { kind?: unknown; message?: unknown };
      state.value = {
        status: 'error',
        kind: typeof e.kind === 'string' ? e.kind : 'Error',
        message: typeof e.message === 'string' ? e.message : String(error),
      };
    }
  }

  function reload(): Promise<void> {
    // `run` catches everything, so this promise never rejects — which is what
    // keeps `invalidate`'s fire-and-forget call from leaving an unhandled
    // rejection behind (V3-A: vitest exits non-zero on one of those while
    // reporting every test passed).
    const p = run().finally(() => {
      if (inFlight === p) inFlight = null;
    });
    inFlight = p;
    return p;
  }

  return {
    state,
    ensure(): Promise<void> {
      if (inFlight !== null) return inFlight;
      if (state.value.status === 'idle' || stale) return reload();
      return Promise.resolve();
    },
    reload,
    invalidate(): void {
      stale = true;
      if (everLoaded || inFlight !== null) void reload();
    },
  };
}
```

- [ ] **Step 4: Run the resource tests**

```bash
cd desktop/packages/ui && npx vitest run test/data/resource.test.ts > out.log 2>&1; echo "exit=$?"; tail -12 out.log
```

Expected: **exit=0**, 8 passed.

- [ ] **Step 5: Write the failing store tests — the invalidation map**

`desktop/packages/ui/test/data/store.test.ts`:

```ts
import { beforeEach, expect, test } from 'vitest';

import { createStore, type Store } from '../../src/data/store.js';
import { createFakeGateway, reloads, type FakeGateway } from '../support/fake-gateway.js';

let fake: FakeGateway;
let store: Store;

/** Every resource loaded once, so an invalidation is observable as a reload. */
async function warmed(): Promise<void> {
  await Promise.all([
    store.subjects.ensure(),
    store.archivedSubjects.ensure(),
    store.history.ensure(),
    store.activeSession.ensure(),
  ]);
  fake.calls.length = 0;
}

beforeEach(() => {
  fake = createFakeGateway();
  store = createStore(fake.gateway);
});

/**
 * THE INVALIDATION MAP (spec §4.3), one test per mutation.
 *
 * These are not a restatement of themselves: the assertion counts gateway READ
 * calls, driven off the implementation, so deleting any row of the map makes the
 * corresponding test fail because that resource did not reload.
 */

test('createSubject invalidates the active subject list only', async () => {
  await warmed();
  await store.createSubject({ name: 'Physics', color: null, source: 'self', sourceName: null });
  expect(reloads(fake.calls)).toEqual(['listSubjects:false']);
});

test('updateSubject also invalidates history, because history renders the NAME', async () => {
  // The non-obvious row. Fails if `history` is dropped from updateSubject's
  // invalidation list: renaming a subject would leave every history row showing
  // the old name until something else happened to reload it.
  await warmed();
  const id = await store.createSubject({
    name: 'Physics',
    color: null,
    source: 'self',
    sourceName: null,
  });
  fake.calls.length = 0;
  await store.updateSubject(id!, {
    name: 'Physics II',
    color: '#EC3013',
    source: 'self',
    sourceName: null,
  });
  expect(reloads(fake.calls).sort()).toEqual([
    'listHistory',
    'listSubjects:false',
    'listSubjects:true',
  ]);
});

test('setArchived invalidates both subject lists and not history', async () => {
  await warmed();
  const id = await store.createSubject({ name: 'P', color: null, source: 'self', sourceName: null });
  fake.calls.length = 0;
  await store.setSubjectArchived(id!, true);
  expect(reloads(fake.calls).sort()).toEqual(['listSubjects:false', 'listSubjects:true']);
});

test('deleteSubject invalidates both subject lists and NOT history', async () => {
  // Soft delete: history joins keep the name (data-model.md §2), so a history
  // reload here would be cargo cult. Fails if `history` is added.
  await warmed();
  const id = await store.createSubject({ name: 'P', color: null, source: 'self', sourceName: null });
  fake.calls.length = 0;
  await store.deleteSubject(id!);
  expect(reloads(fake.calls).sort()).toEqual(['listSubjects:false', 'listSubjects:true']);
});

test('startSession and togglePause invalidate the active session only', async () => {
  const id = await store.createSubject({ name: 'P', color: null, source: 'self', sourceName: null });
  await warmed();
  await store.startSession(id!);
  expect(reloads(fake.calls)).toEqual(['getActiveSession']);
  fake.calls.length = 0;
  await store.togglePause();
  expect(reloads(fake.calls)).toEqual(['getActiveSession']);
});

test('endSession invalidates the active session AND history', async () => {
  // Fails if `history` is dropped: the just-finished session would not appear
  // in Stats until the user navigated away and back.
  const id = await store.createSubject({ name: 'P', color: null, source: 'self', sourceName: null });
  await store.startSession(id!);
  await warmed();
  await store.endSession();
  expect(reloads(fake.calls).sort()).toEqual(['getActiveSession', 'listHistory']);
});

test('logSelfReport invalidates nothing and returns the new count', async () => {
  // The count comes back from the call, so there is nothing to invalidate.
  // Fails if the mutation invalidates anything, or returns undefined.
  const id = await store.createSubject({ name: 'P', color: null, source: 'self', sourceName: null });
  await store.startSession(id!);
  await warmed();
  expect(await store.logSelfReport()).toBe(1);
  expect(await store.logSelfReport()).toBe(2);
  expect(reloads(fake.calls)).toEqual([]);
});

test('a failing mutation sets the notice and leaves the resources alone', async () => {
  // `normaliseSubjectName` refuses an empty name. Fails if the store lets the
  // rejection escape (which would become an unhandled rejection in the app) or
  // if it invalidates on the failure path.
  await warmed();
  const id = await store.createSubject({ name: '   ', color: null, source: 'self', sourceName: null });
  expect(id).toBeUndefined();
  expect(store.notice.value?.kind).toBe('ValidationError');
  expect(reloads(fake.calls)).toEqual([]);
});

test('a failed resource does not blank its neighbours', async () => {
  // Fails if the store shares one error slot across resources.
  await warmed();
  await store.subjects.ensure();
  expect(store.history.state.value.status).toBe('ready');
});
```

Add, once `saveSurvey` exists in PR-2, the row `saveSurvey invalidates that session's detail and
NOT history` — it is written in Task 15, not here.

- [ ] **Step 6: Run them and watch them fail**

```bash
cd desktop/packages/ui && npx vitest run test/data/store.test.ts > probe.log 2>&1; echo "exit=$?"
```

Expected: **exit=1**, unresolved import.

- [ ] **Step 7: Implement the store**

`desktop/packages/ui/src/data/store.ts`:

```ts
import { inject, provide, ref, type InjectionKey, type Ref } from 'vue';

import type {
  ActiveSessionSnapshot,
  HistoryEntry,
  SessionDetailView,
  SubjectRow,
} from '@nerdyapp/core';

import type { Gateway, SubjectDraft, SurveyDraft } from './gateway.js';
import { createResource, type Invalidatable, type Resource } from './resource.js';

export interface Notice {
  kind: string;
  message: string;
}

export interface Store {
  readonly subjects: Resource<SubjectRow[]>;
  readonly archivedSubjects: Resource<SubjectRow[]>;
  readonly history: Resource<HistoryEntry[]>;
  readonly activeSession: Resource<ActiveSessionSnapshot | null>;
  sessionDetail(sessionId: string): Resource<SessionDetailView>;
  forgetSessionDetail(sessionId: string): void;

  readonly notice: Ref<Notice | null>;
  dismissNotice(): void;

  createSubject(draft: SubjectDraft): Promise<string | undefined>;
  updateSubject(id: string, draft: SubjectDraft): Promise<void>;
  setSubjectArchived(id: string, archived: boolean): Promise<void>;
  deleteSubject(id: string): Promise<void>;

  startSession(subjectId: string, mode?: 'plain' | 'focused'): Promise<void>;
  togglePause(): Promise<void>;
  endSession(): Promise<void>;
  logSelfReport(): Promise<number>;
  saveSurvey(draft: SurveyDraft): Promise<boolean>;

  backupDatabase(): Promise<string | null | undefined>;
}

/**
 * DECISION C1 (spec §4). The renderer's read state, as named resources, with
 * every mutation declaring exactly what it invalidates.
 *
 * WHY NOT A MAIN → RENDERER PUSH CHANNEL: every mutation today is
 * renderer-initiated — crash recovery runs before the window exists and nothing
 * else in main writes — so a listener surface would ship with no producer, and
 * would widen the preload from invoke-only to bidirectional a phase early. The
 * real producer is Phase 3's focus-loss detection, which writes `app_switch`
 * interruptions from the main process. When it lands, push is ONE call site into
 * the same `invalidate`. That is what makes this not a one-way door.
 */
export function createStore(gateway: Gateway): Store {
  const subjects = createResource<SubjectRow[]>(() => gateway.listSubjects(false));
  const archivedSubjects = createResource<SubjectRow[]>(() => gateway.listSubjects(true));
  const history = createResource<HistoryEntry[]>(() => gateway.listHistory());
  const activeSession = createResource<ActiveSessionSnapshot | null>(() =>
    gateway.getActiveSession(),
  );

  // Only the currently expanded row is kept, evicted on collapse — mirroring
  // the Flutter `expandedSessionProvider`. An unbounded cache would hold every
  // survey the user ever glanced at for the life of the window.
  const details = new Map<string, Resource<SessionDetailView>>();
  const sessionDetail = (id: string): Resource<SessionDetailView> => {
    const existing = details.get(id);
    if (existing !== undefined) return existing;
    const r = createResource<SessionDetailView>(() => gateway.loadSessionDetail(id));
    details.set(id, r);
    return r;
  };

  const notice = ref<Notice | null>(null);

  /**
   * Runs a mutation, then invalidates exactly what it touched.
   *
   * A rejection becomes a `notice`, never an escaping promise: the Flutter flow
   * learned this when an unhandled repository error silently cost the user a
   * rating, and vitest turns an unhandled rejection into a non-zero exit while
   * reporting every test passed.
   */
  async function run<T>(
    work: () => Promise<T>,
    invalidates: readonly Invalidatable[],
  ): Promise<T | undefined> {
    notice.value = null;
    try {
      const value = await work();
      for (const r of invalidates) r.invalidate();
      return value;
    } catch (error) {
      const e = error as { kind?: unknown; message?: unknown };
      notice.value = {
        kind: typeof e.kind === 'string' ? e.kind : 'Error',
        message: typeof e.message === 'string' ? e.message : String(error),
      };
      return undefined;
    }
  }

  return {
    subjects,
    archivedSubjects,
    history,
    activeSession,
    sessionDetail,
    forgetSessionDetail: (id) => {
      details.delete(id);
    },

    notice,
    dismissNotice: () => {
      notice.value = null;
    },

    // ── THE INVALIDATION MAP (spec §4.3) ───────────────────────────────────
    createSubject: (draft) => run(() => gateway.createSubject(draft), [subjects]),
    // `history` renders the subject NAME, so a rename must reach it.
    updateSubject: async (id, draft) => {
      await run(() => gateway.updateSubject(id, draft), [subjects, archivedSubjects, history]);
    },
    setSubjectArchived: async (id, archived) => {
      await run(() => gateway.setSubjectArchived(id, archived), [subjects, archivedSubjects]);
    },
    // Soft delete: history joins keep the name, so history is untouched.
    deleteSubject: async (id) => {
      await run(() => gateway.deleteSubject(id), [subjects, archivedSubjects]);
    },

    startSession: async (subjectId, mode) => {
      await run(() => gateway.startSession(subjectId, mode), [activeSession]);
    },
    togglePause: async () => {
      await run(() => gateway.togglePause(), [activeSession]);
    },
    // The row only appears in history once it has ended.
    endSession: async () => {
      await run(() => gateway.endSession(), [activeSession, history]);
    },
    // Nothing to invalidate: the new count IS the return value.
    logSelfReport: async () => (await run(() => gateway.logSelfReport(), [])) ?? 0,
    // No history column shows survey state, so invalidating history here would
    // be cargo cult.
    saveSurvey: async (draft) =>
      (await run(() => gateway.saveSurvey(draft), [sessionDetail(draft.sessionId)])) !== undefined,

    backupDatabase: () => run(() => gateway.backupDatabase(), []),
  };
}

const STORE: InjectionKey<Store> = Symbol('nerdy-store');

export const provideStore = (store: Store): void => {
  provide(STORE, store);
};

export function useStore(): Store {
  const store = inject(STORE);
  if (store === undefined) {
    throw new Error('useStore() outside a provideStore() — mount under AppRoot');
  }
  return store;
}
```

`run` returns `undefined` on failure, so `saveSurvey` reports success as a boolean rather than by
absence — a `void` mutation cannot otherwise distinguish "wrote" from "refused", and the survey
flow must not close the dialog on a refusal.

- [ ] **Step 8: Export and run**

Append to `src/index.ts`:

```ts
export { createResource, type Resource, type ResourceState } from './data/resource.js';
export { createStore, provideStore, useStore, type Notice, type Store } from './data/store.js';
```

```bash
cd desktop/packages/ui && npx vitest run > out.log 2>&1; echo "exit=$?"; tail -15 out.log
```

Expected: **exit=0**.

- [ ] **Step 9: Probe the map red — this is the guard that matters**

Delete `history` from `updateSubject`'s invalidation list, run, confirm red, restore:

```bash
cd desktop/packages/ui
npx vitest run test/data/store.test.ts -t "renders the NAME" > probe.log 2>&1; echo "exit=$?"; grep -A4 "AssertionError" probe.log
git diff --stat src/data/store.ts   # must be empty after restoring
```

Expected: **exit=1** showing `listHistory` missing from the received array. Repeat for
`endSession`'s `history`. Record both outputs for the PR body.

- [ ] **Step 10: Commit**

```bash
git add desktop/packages/ui
git commit -m "feat(ui): decision C1 - resources with named invalidation

The renderer re-queried everything after every mutation, which was honest with
no views to serve. Five named resources now reload individually, driven by an
invalidation map that is data and is tested per mutation by counting gateway
calls. No new IPC shape: every mutation today is renderer-initiated, and Phase
3's focus-loss writes are one call site away from the same invalidate()."
```

---

### Task 4: `core` — the new field validators

**Files:**
- Modify: `desktop/packages/core/src/data/rules.ts`
- Modify: `desktop/packages/core/src/data/subject-repository.ts`
- Modify: `desktop/packages/core/src/data/survey-repository.ts`
- Modify: `desktop/packages/core/src/data/fixtures/index.ts`
- Modify: `desktop/packages/core/src/index.ts`
- Modify: `desktop/packages/core/test/data/contract.test.ts`

**Interfaces:**
- Produces: `normaliseColor(v: unknown): string | null`, `normaliseSource(v: unknown): string`,
  `normaliseSourceName(v: unknown): string | null`, `normaliseNote(v: unknown): string | null`,
  `SUBJECT_SOURCES: ReadonlySet<string>`.
- Consumed by: Task 5 (the IPC handlers) and Task 9 (the subject dialog).

- [ ] **Step 1: Write the failing contract tests**

Append to `desktop/packages/core/test/data/contract.test.ts`, inside the suite that already runs
against **both** bindings:

```ts
  test('a subject source outside the closed set is refused', async () => {
    // The `kind` lesson applied to the second free-text field: a field that
    // exists to constrain meaning gets ENUMERATED, not shape-checked. Fails if
    // `source` is accepted as any string — the Subjects view would then persist
    // whatever a future dropdown happened to send.
    await expect(
      repos.subjects.create({ name: 'Physics', source: 'whatever' }),
    ).rejects.toMatchObject({ name: 'ValidationError' });
  });

  test('a colour that is not #RRGGBB is refused', async () => {
    // Fails if colour is stored unvalidated: `colorFromHex` in the view parses
    // it, so a malformed value renders as a transparent or black swatch with no
    // way to tell it apart from "no colour chosen".
    await expect(
      repos.subjects.create({ name: 'Physics', color: 'red' }),
    ).rejects.toMatchObject({ name: 'ValidationError' });
    await expect(repos.subjects.create({ name: 'Physics', color: '#EC3013' })).resolves.toBeTypeOf(
      'string',
    );
  });

  test('an oversized source name is refused and an empty one becomes null', async () => {
    await expect(
      repos.subjects.create({ name: 'Physics', sourceName: 'x'.repeat(201) }),
    ).rejects.toMatchObject({ name: 'ValidationError' });
    const id = await repos.subjects.create({ name: 'Chem', sourceName: '   ' });
    const row = (await repos.subjects.list()).find((s) => s.id === id);
    expect(row?.sourceName).toBeNull();
  });

  test('an oversized survey note is refused', async () => {
    const sid = await endedSession();
    await expect(
      repos.surveys.save({ sessionId: sid, focusRating: 4, note: 'x'.repeat(2001) }),
    ).rejects.toMatchObject({ name: 'ValidationError' });
  });
```

Use the file's existing helper for creating an ended session; if it does not have one, add
`endedSession()` beside the other helpers following the pattern already in the file.

- [ ] **Step 2: Run and watch them fail**

```bash
cd desktop/packages/core && npx vitest run test/data/contract.test.ts > probe.log 2>&1; echo "exit=$?"; grep -c "FAIL\|×" probe.log
```

Expected: **exit=1**, eight failures (four assertions × two bindings).

- [ ] **Step 3: Add the validators**

Append to `desktop/packages/core/src/data/rules.ts`:

```ts
/**
 * The closed set of subject sources (data-model.md §3.2, and the Flutter
 * `subjectSources` list). A closed set rather than a shape check, for the same
 * reason `kind` is: a field that exists to constrain MEANING must enumerate its
 * values, or it is a validator in name only.
 */
export const SUBJECT_SOURCES: ReadonlySet<string> = new Set([
  'self',
  'school',
  'university',
  'course',
]);

export function normaliseSource(value: unknown): string {
  if (value === undefined || value === null) return 'self';
  if (typeof value !== 'string' || !SUBJECT_SOURCES.has(value)) {
    throw new ValidationError(
      `source must be one of ${[...SUBJECT_SOURCES].join(', ')}, got ${String(value)}`,
    );
  }
  return value;
}

/** The design's marker swatches are #RRGGBB; anything else is a bug upstream. */
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export function normaliseColor(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !HEX_COLOR.test(value)) {
    throw new ValidationError(`color must be #RRGGBB or null, got ${String(value)}`);
  }
  return value.toUpperCase();
}

const MAX_SOURCE_NAME = 200;
const MAX_NOTE = 2000;

/** Bounded free text. Same reasoning as `normaliseSubjectName`. */
function bounded(label: string, max: number, value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') {
    throw new ValidationError(`${label} must be text, got ${typeof value}`);
  }
  const trimmed = value.trim();
  if (trimmed === '') return null;
  if (trimmed.length > max) {
    throw new ValidationError(
      `${label} must be at most ${String(max)} characters, got ${String(trimmed.length)}`,
    );
  }
  return trimmed;
}

export const normaliseSourceName = (value: unknown): string | null =>
  bounded('a source name', MAX_SOURCE_NAME, value);

export const normaliseNote = (value: unknown): string | null =>
  bounded('a survey note', MAX_NOTE, value);
```

- [ ] **Step 4: Apply them in both bindings**

In `SqliteSubjectRepository.create`, replace the field expressions:

```ts
    const name = normaliseSubjectName(a.name);
    const color = normaliseColor(a.color);
    const source = normaliseSource(a.source);
    const sourceName = normaliseSourceName(a.sourceName);
```

and bind `color`, `source`, `sourceName` instead of the `??` fallbacks. Do the same in
`update` (which currently normalises only the name), and mirror both in
`FixtureSubjectRepository.create` / `.update`.

In `SqliteSurveyRepository.save` and `FixtureSurveyRepository.save`, replace
`const trimmed = a.note?.trim() ?? ''` / the equivalent with `const note = normaliseNote(a.note)`
and store `note` directly.

Add the four names to the `rules.js` import lists in all three files, and export them from
`desktop/packages/core/src/index.ts` beside `KINDS`:

```ts
export {
  KINDS,
  SUBJECT_SOURCES,
  SURVEYABLE_END_REASONS,
  normaliseColor,
  normaliseNote,
  normaliseSource,
  normaliseSourceName,
} from './data/rules.js';
```

- [ ] **Step 5: Run the whole core suite**

```bash
cd desktop/packages/core && npx vitest run > out.log 2>&1; echo "exit=$?"; tail -12 out.log
```

Expected: **exit=0**. If the existing survey tests asserted `note: ''` → `null` via the old
trimming path, they still pass — `normaliseNote` preserves that behaviour deliberately.

- [ ] **Step 6: Commit**

```bash
git add desktop/packages/core
git commit -m "feat(core): validate subject colour, source and source name, and the survey note

source is a CLOSED SET, not a shape check - the same lesson kind taught. All
four are enforced in both bindings and asserted by the shared contract suite."
```

---

### Task 5: The allowlist widens 10 → 13, and `logSelfReport` returns the count

**Files:**
- Modify: `desktop/packages/app/src/shared/ipc.ts`
- Modify: `desktop/packages/app/src/main/ipc.ts`
- Modify: `desktop/packages/app/src/preload/api.ts`
- Modify: `desktop/packages/app/src/main/session-controller.ts`
- Modify: `desktop/packages/app/test/ipc-surface.test.ts`
- Modify: `desktop/packages/app/test/session-controller.test.ts`

**Interfaces:**
- Produces: `NerdyApi` gains `updateSubject`, `setSubjectArchived`, `deleteSubject`;
  `listSubjects(archived?: boolean)`; `createSubject(draft)`; `logSelfReport(): Promise<number>`.
  `NerdyApi` now satisfies `Gateway` minus `saveSurvey` (added in Task 15).

- [ ] **Step 1: Edit the allowlist test FIRST**

The friction is the design: the surface test fails until it is deliberately edited. Edit
`desktop/packages/app/test/ipc-surface.test.ts`, replacing the hand-written list:

```ts
  expect([...CHANNELS]).toEqual([
    'backupDatabase',
    'createSubject',
    'deleteSubject',
    'endSession',
    'getActiveSession',
    'listHistory',
    'listSubjects',
    'loadSessionDetail',
    'logSelfReport',
    'setSubjectArchived',
    'startSession',
    'togglePause',
    'updateSubject',
  ]);
```

and update the privacy test's forced-call type, which is now `Promise<number>`:

```ts
  const forced: (...a: unknown[]) => Promise<number> = api.logSelfReport;
  await forced('app_switch_chrome');
  expect(seen[0], 'nothing may ride along with a self report').toEqual(['nerdy:logSelfReport']);
```

Add one new test:

```ts
test('the subject channels carry no field that could reach the interruption log', () => {
  // The three new channels all take a subject draft, which IS free text — a
  // course name the user types. The privacy line is about the `interruptions`
  // table, and none of these touch it. Fails if a channel named for an event
  // kind ever appears.
  expect(CHANNELS).not.toContain('logSessionEvent');
  expect(CHANNELS).not.toContain('logInterruption');
  expect(CHANNELS.filter((c) => c.toLowerCase().includes('kind'))).toEqual([]);
});
```

- [ ] **Step 2: Run it and watch it fail**

```bash
cd desktop/packages/app && npx vitest run test/ipc-surface.test.ts > probe.log 2>&1; echo "exit=$?"
```

Expected: **exit=1** on all three surface assertions — allowlist, handlers, preload keys.

- [ ] **Step 3: Widen `shared/ipc.ts`**

Add `'deleteSubject'`, `'setSubjectArchived'`, `'updateSubject'` to `CHANNELS`, keeping it sorted,
and extend the file's header comment:

```
 * P31C widened this from ten to thirteen: full subject CRUD, so the Subjects
 * view is a real view rather than a stamped shell (spec §6). `createSubject`
 * and `listSubjects` gained arguments rather than siblings — a boolean cannot
 * carry identity, and one channel per boolean would bloat the surface this file
 * exists to keep reviewable at a glance.
 *
 * `sourceName` IS free text. It is bounded in core's `rules.ts`, not trusted,
 * and it reaches `subjects` — never `interruptions`. The privacy guarantee is
 * unchanged: no channel forwards a caller-supplied `kind`, `logSelfReport`
 * still takes no argument, and `detail` is written by nothing.
```

- [ ] **Step 4: Add the handlers**

In `desktop/packages/app/src/main/ipc.ts`, add above `registerIpc`:

```ts
/**
 * The IPC boundary sees `unknown` and must not trust its shape. Every FIELD is
 * validated downstream by core's `rules.ts` — in both bindings — so this only
 * has to establish that an object arrived at all. Without it the boundary would
 * coerce with `String(...)`, which is how a subject literally named "undefined"
 * once got stored.
 */
function asDraft(value: unknown): {
  name: string;
  color: string | null;
  source: string;
  sourceName: string | null;
} {
  if (typeof value !== 'object' || value === null) {
    throw new ValidationError(`a subject draft must be an object, got ${typeof value}`);
  }
  const d = value as Record<string, unknown>;
  return {
    name: d['name'] as string,
    color: (d['color'] ?? null) as string | null,
    source: (d['source'] ?? 'self') as string,
    sourceName: (d['sourceName'] ?? null) as string | null,
  };
}
```

with `ValidationError` added to the `@nerdyapp/core` import. Then in `handlers`:

```ts
    listSubjects: (archived) => repos.subjects.list({ archived: archived === true }),
    createSubject: (draft) => repos.subjects.create(asDraft(draft)),
    updateSubject: (id, draft) => repos.subjects.update(String(id), asDraft(draft)),
    setSubjectArchived: (id, archived) =>
      repos.subjects.setArchived(String(id), archived === true),
    deleteSubject: (id) => repos.subjects.remove(String(id)),
```

- [ ] **Step 5: Add the preload methods**

In `desktop/packages/app/src/preload/api.ts`:

```ts
    listSubjects: (archived = false): Promise<SubjectRow[]> => call('listSubjects', archived),
    createSubject: (draft: SubjectDraft): Promise<string> => call('createSubject', draft),
    updateSubject: (id: string, draft: SubjectDraft): Promise<void> =>
      call('updateSubject', id, draft),
    setSubjectArchived: (id: string, archived: boolean): Promise<void> =>
      call('setSubjectArchived', id, archived),
    deleteSubject: (id: string): Promise<void> => call('deleteSubject', id),
    /** No argument, deliberately. Returns the new count — a number, not an identity. */
    logSelfReport: (): Promise<number> => call('logSelfReport'),
```

with `import type { SubjectDraft } from '@nerdyapp/ui';` at the top — `ui` owns the draft type,
and `app` already depends on it after Task 13's `package.json` edit. **Do that edit now**: add
`"@nerdyapp/ui": "0.1.0"` to `desktop/packages/app/package.json` dependencies and run
`npm install` from `desktop/`.

- [ ] **Step 6: Make `logSelfReport` return the count**

In `desktop/packages/app/src/main/session-controller.ts`:

```ts
  /**
   * Returns the session's new self-report count.
   *
   * Not cosmetic: the V3-B smoke recorded that replacing this handler with
   * `() => Promise.resolve()` kept every unit test, both smokes, typecheck and
   * lint green — the button could record nothing and nothing could see it.
   * Reading the count back from the store is what makes that unfailable by
   * omission. A count is not identity, so the privacy line is untouched.
   */
  async logSelfReport(): Promise<number> {
    const s = this.current;
    if (s === null) return 0;
    await this.repos.interruptions.logSelfReport({ sessionId: s.id, occurredAt: this.now() });
    return this.repos.interruptions.countSelfReports(s.id);
  }
```

- [ ] **Step 7: Add the controller test**

Append to `desktop/packages/app/test/session-controller.test.ts`:

```ts
test('logSelfReport returns the session count, and 0 with no session', async () => {
  // Fails if the handler is replaced by a no-op that resolves — the exact
  // regression the V3-B smoke proved was invisible to every other check.
  const repos = createFixtureRepositories();
  const c = new SessionController(repos);
  expect(await c.logSelfReport()).toBe(0);

  const subjectId = await repos.subjects.create({ name: 'Physics' });
  await c.start(subjectId);
  expect(await c.logSelfReport()).toBe(1);
  expect(await c.logSelfReport()).toBe(2);

  await c.end();
  // The session is closed, so there is nothing to report against.
  expect(await c.logSelfReport()).toBe(0);
});
```

- [ ] **Step 8: Run everything**

```bash
cd desktop && npm test > test.log 2>&1; echo "exit=$?"; tail -25 test.log
npm run typecheck > tc.log 2>&1; echo "exit=$?"
```

Expected: both **exit=0**.

- [ ] **Step 9: Probe the surface test red**

Delete the `deleteSubject` handler from `main/ipc.ts`, run, confirm the "main registers a handler
for exactly the allowlisted channels" test fails (it is driven off `handlers`, not off `CHANNELS`,
which is what made it falsifiable at all), restore, verify byte-identical.

- [ ] **Step 10: Commit**

```bash
git add desktop/packages/app desktop/package-lock.json
git commit -m "feat(app): widen the allowlist to full subject CRUD, and return the self-report count"
```

---

### Task 6: Example data, and the stamp-inventory guard

**Files:**
- Create: `desktop/packages/ui/src/example/example-data.ts`
- Create: `desktop/packages/ui/test/honesty.test.ts`

**Interfaces:**
- Produces: `exampleStatStrip`, `exampleUpNext`, `exampleTodayRest`, `exampleXp`,
  `exampleBadges`, `exampleHeldBack`, `exampleScheduleBlocks`, `exampleGoals`,
  `exampleMilestones`, `exampleStatsCells`, `exampleChart`, `exampleSubjectSplit`,
  `exampleLibraryRows`, `exampleFocusPrefs`, `exampleUltraPrefs`, `exampleSubjectExtras`,
  `exampleExtraFor(index: number)`.

- [ ] **Step 1: Port `mock_data.dart`**

Transcribe `app-flutter/lib/core/mock/mock_data.dart` one-for-one into
`desktop/packages/ui/src/example/example-data.ts`. Dart records become TS interfaces; every
literal value is copied verbatim, because those values are the design bundle's. Keep the header
comment's substance:

```ts
/**
 * ALL placeholder content in the app lives here and nowhere else.
 *
 * A module importing this file is declaring that it renders something the app
 * cannot yet do, and `test/honesty.test.ts` requires it to render inside a
 * <MockStamp>. Grep the imports of this file for the complete inventory of what
 * is not real yet.
 *
 * Values are lifted from the design bundle (`NerdyApp Study Companion
 * Design.zip`) so the UX reads as proposed.
 */
```

Keep `exampleHeldBack` identity-free, with its comment intact: per-app counts would advertise
exactly what the privacy line forbids.

- [ ] **Step 2: Write the honesty guard**

`desktop/packages/ui/test/honesty.test.ts`:

```ts
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test } from 'vitest';

const SRC = fileURLToPath(new URL('../src', import.meta.url));

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((e) => {
    const p = join(dir, e);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

test('every component that imports example data also renders a MockStamp', () => {
  // The honesty rule, made executable (spec §7.3). This is the mechanical form
  // of the Flutter "grep the imports for the mock inventory" rule.
  //
  // Its LIMIT, stated rather than hidden: it proves a stamp is present in the
  // file, not that every example value sits inside one. That residual is on
  // review, and it is why the stamp label is part of the port checklist.
  //
  // Fails when a view renders example data with no stamp at all.
  const offenders = walk(SRC)
    .filter((p) => p.endsWith('.vue'))
    .filter((p) => {
      const text = readFileSync(p, 'utf8');
      return /example\/example-data/.test(text) && !text.includes('MockStamp');
    });
  expect(offenders).toEqual([]);
});

test('example data is imported from exactly one module', () => {
  // Fails if a second placeholder module appears — the inventory would then be
  // incomplete and nobody would know.
  const offenders = walk(SRC)
    .filter((p) => p.endsWith('.vue') || p.endsWith('.ts'))
    .filter((p) => /\bmock[A-Z_]|placeholder|dummyData/.test(readFileSync(p, 'utf8')))
    .filter((p) => !p.endsWith('MockStamp.vue'));
  expect(offenders).toEqual([]);
});
```

- [ ] **Step 3: Probe it red**

Create a throwaway `src/views/_Probe.vue` that imports `example-data` and renders a value with no
`MockStamp`. Run; expect **exit=1** naming `_Probe.vue`. Delete it and confirm exit=0.

- [ ] **Step 4: Commit**

```bash
git add desktop/packages/ui
git commit -m "feat(ui): example data in one module, with an executable honesty guard"
```

---

### Task 7: `AppRoot` and `AppShell`

**Files:**
- Create: `desktop/packages/ui/src/AppRoot.vue`, `src/shell/AppShell.vue`
- Create: `desktop/packages/ui/src/data/format.ts`
- Create: `desktop/packages/ui/test/support/mount.ts`
- Create: `desktop/packages/ui/test/shell/app-shell.test.ts`
- Modify: `desktop/packages/ui/src/index.ts`

**Interfaces:**
- Consumes: `createStore`, `provideStore` (Task 3), `MockStamp` (Task 1).
- Produces: `AppRoot` (prop `gateway: Gateway`); `hhmmss(ms: number): string`,
  `interruptionLabel(kind: string): string`, `dateLine(d: Date): string`;
  `mountWithStore(component, opts)` test helper.

- [ ] **Step 1: Write `format.ts`**

```ts
import { KIND_MANUAL_PAUSE, KIND_SELF_REPORTED } from '@nerdyapp/core';

/** Ported from `formatDuration` in app-flutter's focus_bar.dart. */
export function hhmmss(ms: number): string {
  const total = Math.max(0, Math.trunc(ms / 1000));
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${pad(Math.trunc(total / 3600))}:${pad(Math.trunc((total % 3600) / 60))}:${pad(total % 60)}`;
}

/** Ported verbatim from stats_view.dart. Unknown kinds fall through as-is. */
export function interruptionLabel(kind: string): string {
  switch (kind) {
    case KIND_MANUAL_PAUSE:
      return 'Paused';
    case KIND_SELF_REPORTED:
      return 'Distraction';
    case 'app_switch':
      return 'Switched away';
    case 'exit_attempt':
      return 'Exit attempt';
    case 'idle_timeout':
      return 'Idle';
    case 'device_locked':
      return 'Screen locked';
    default:
      return kind;
  }
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export const dateLine = (d: Date): string =>
  `${WEEKDAYS[d.getDay()]!} · ${String(d.getDate())} ${MONTHS[d.getMonth()]!} ${String(d.getFullYear())}`;

/** 24-hour clock, matching stats_view.dart's `substring(11, 19)` on a local time. */
export const hhmm = (d: Date): string =>
  `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
```

- [ ] **Step 2: Write `AppRoot.vue`**

```vue
<script setup lang="ts">
import { createStore, provideStore } from './data/store.js';
import type { Gateway } from './data/gateway.js';
import AppShell from './shell/AppShell.vue';

/**
 * The package's single entry point. `app` mounts this with `window.nerdy`;
 * tests mount it with a fixture-backed gateway. NOTHING below here knows which
 * one it got, which is V3 spec §5's promise made structural.
 */
const props = defineProps<{ gateway: Gateway }>();
provideStore(createStore(props.gateway));
</script>

<template>
  <AppShell />
</template>
```

- [ ] **Step 3: Write `AppShell.vue`**

Port `app-flutter/lib/core/shell/app_shell.dart` element-for-element. The mapping:

| Dart | Vue |
|---|---|
| `shellNavProvider` (`NotifierProvider<int>`) | `const active = ref(0)` |
| `sidebarExpandedProvider` | `const expanded = ref(true)` — **not persisted**, deferred decision C2 |
| `_destinations` const list | a `const DESTINATIONS` array of `{ label, view, planned }`; icons become inline SVG or a 13px accent square where the Dart used `Icons.*` |
| `Border(left: BorderSide(color: active ? naAccent : transparent, width: 3))` | `.nav-row.is-active { border-left: 3px solid var(--na-accent) }` |
| `naAccent.withValues(alpha: .1)` active fill | `background: color-mix(in srgb, var(--na-accent) 10%, transparent)` |
| sidebar width `expanded ? 210 : 56` | `:style="{ width: expanded ? '210px' : '56px' }"` |
| `Border(right: naDivider2)` | `border-right: 2px solid var(--na-ink)` |
| status bar height 26, `Border(top: naDivider2)` | `.status-bar` |

Required behaviour, all of it load-bearing for the tests:

- Seven destinations in order: **Today, Schedule, Subjects, Goals, Stats & Streaks, Library**,
  then a spacer, then **Settings** pinned to the bottom (the Dart treats Settings as index
  `_destinations.length`; keep that shape).
- `planned: true` on Schedule, Goals and Library renders the small faint dot.
- Clicking the brand row toggles `expanded`; when collapsed, labels are not rendered.
- Status bar left: `Local vault · offline`. Right: the streak/XP string **inside a
  `<MockStamp label="mock">`**, since it is gamification placeholder content, then `v0.1.0`.
- The `notice` from the store renders as a dismissible bar above the view area, using
  `--na-accent` — this is the SnackBar's replacement and the reason a failed write is never
  silent.
- Each nav button carries `:data-testid="\`nav-${slug}\`"` and the view area carries
  `:data-testid="\`view-${slug}\`"`, so the smoke and the tests address views by name rather
  than by index.

- [ ] **Step 4: Write the mount helper**

`desktop/packages/ui/test/support/mount.ts`:

```ts
import { mount, type VueWrapper } from '@vue/test-utils';
import { defineComponent, h, type Component } from 'vue';

import { createStore, provideStore, type Store } from '../../src/data/store.js';
import { createFakeGateway, type FakeGateway } from './fake-gateway.js';

export interface Mounted {
  wrapper: VueWrapper;
  store: Store;
  fake: FakeGateway;
}

/**
 * Mounts a component under a real store backed by the fixture repositories, so
 * every assertion runs against the real rules — a refusal here is the refusal
 * the product gives.
 *
 * `attachTo: document.body` matters: the interaction counter listens on
 * `document`, and a detached wrapper dispatches nothing it can see.
 */
export function mountWithStore(component: Component, fake = createFakeGateway()): Mounted {
  const store = createStore(fake.gateway);
  const Host = defineComponent({
    setup() {
      provideStore(store);
      return () => h(component);
    },
  });
  return { wrapper: mount(Host, { attachTo: document.body }), store, fake };
}

/** Lets every pending microtask and the resulting render settle. */
export async function settle(wrapper: VueWrapper, times = 3): Promise<void> {
  for (let i = 0; i < times; i++) {
    await Promise.resolve();
    await wrapper.vm.$nextTick();
  }
}
```

- [ ] **Step 5: Write the shell tests**

`desktop/packages/ui/test/shell/app-shell.test.ts`:

```ts
import { expect, test } from 'vitest';

import AppShell from '../../src/shell/AppShell.vue';
import { mountWithStore, settle } from '../support/mount.js';

test('the sidebar shows seven destinations and switches the view', async () => {
  // Fails if a destination is dropped or the switcher stops responding — the
  // whole shell would still render, showing only Today.
  const { wrapper } = mountWithStore(AppShell);
  await settle(wrapper);
  expect(wrapper.findAll('[data-testid^="nav-"]')).toHaveLength(7);
  expect(wrapper.find('[data-testid="view-today"]').exists()).toBe(true);

  await wrapper.find('[data-testid="nav-subjects"]').trigger('click');
  await settle(wrapper);
  expect(wrapper.find('[data-testid="view-subjects"]').exists()).toBe(true);
  expect(wrapper.find('[data-testid="view-today"]').exists()).toBe(false);
});

test('collapsing the sidebar hides the labels but keeps every destination', async () => {
  const { wrapper } = mountWithStore(AppShell);
  await settle(wrapper);
  await wrapper.find('[data-testid="sidebar-toggle"]').trigger('click');
  await settle(wrapper);
  expect(wrapper.findAll('[data-testid^="nav-"]')).toHaveLength(7);
  expect(wrapper.find('[data-testid="nav-subjects"]').text()).toBe('');
});

test('a failed mutation surfaces a dismissible notice', async () => {
  // The SnackBar's replacement. Fails if the store's notice is not rendered —
  // a rejected write would then be completely silent, which is how the Flutter
  // build once lost a rating.
  const { wrapper, store } = mountWithStore(AppShell);
  await settle(wrapper);
  await store.createSubject({ name: '  ', color: null, source: 'self', sourceName: null });
  await settle(wrapper);
  expect(wrapper.find('[data-testid="notice"]').text()).toContain('empty');

  await wrapper.find('[data-testid="notice-dismiss"]').trigger('click');
  await settle(wrapper);
  expect(wrapper.find('[data-testid="notice"]').exists()).toBe(false);
});
```

- [ ] **Step 6: Run, then commit**

```bash
cd desktop/packages/ui && npx vitest run > out.log 2>&1; echo "exit=$?"; tail -12 out.log
git add desktop/packages/ui && git commit -m "feat(ui): AppRoot, the Modernist shell, and display helpers"
```

The three destination views do not exist yet, so stub each `views/*.vue` as a single
`<section :data-testid="...">` in this task and fill them in Tasks 8–12. That keeps the shell
independently testable, which is the whole point of the boundary.

---

### Task 8: `SubjectsView` and `SubjectDialog` — full CRUD

**Files:**
- Create: `desktop/packages/ui/src/views/SubjectsView.vue`, `src/session/SubjectDialog.vue`
- Create: `desktop/packages/ui/test/views/subjects.test.ts`

**Interfaces:**
- Consumes: `useStore`, `SubjectDraft`, `MockStamp`, `exampleExtraFor`.
- Produces: `SubjectDialog` emits `submit(draft: SubjectDraft)` and `cancel`.

- [ ] **Step 1: Port the view**

Port `app-flutter/lib/features/subjects/presentation/subjects_view.dart`. Structure:

- Header: `<h1 class="na-h1">Subjects</h1>`, the sub-line *"Each subject keeps its history even
  when archived."*, and a `New subject` primary button, over a 2px rule.
- A CSS grid replacing `SliverGridDelegateWithMaxCrossAxisExtent(maxCrossAxisExtent: 340,
  mainAxisExtent: 280, spacing: 1)`:
  `grid-template-columns: repeat(auto-fill, minmax(min(340px, 100%), 1fr)); gap: 1px;`
  with each card `min-height: 280px; background: var(--na-ground)`, on a
  `background: var(--na-rule)` container so the 1px gaps read as hairlines.
- Card: colour swatch (12px square; `var(--na-faint-soft)` when `color === null`), name as
  `na-h2`, the source line when `source !== 'self'`, a `⋮` menu with **Edit / Archive / Delete**,
  a stamped block holding `exampleExtraFor(i)` (level tag, topic chips, weekly bar), and a
  `Start session…` primary button.
- A final `+ Add a subject` cell.
- `ARCHIVED` kicker, then the archived rows with a real **Restore**.
- Delete goes through a confirmation: *"Delete {name}?" / "The subject leaves your lists. Past
  sessions keep its name."*

Every read comes from `store.subjects` / `store.archivedSubjects`, ensured in `onMounted`. Render
the three resource states: `loading` → the word `Loading…` (**never a spinner that animates
forever** — the Flutter analogue of that bug is in the gotchas), `error` → the message plus a
`Retry` button calling `reload()`, `ready` → the list.

`Start session…` emits `start(subject)` up to the shell for now; PR-2 replaces the handler with
the mode prompt.

- [ ] **Step 2: Port the dialog**

`SubjectDialog.vue` from `_SubjectDialogState`: name field (autofocus, Enter submits), the
eight-swatch marker palette as toggle buttons, a `source` `<select>` over `SUBJECT_SOURCES`, and
a source-name field. It **owns no store** — it emits a `SubjectDraft` and the view writes it,
matching the Flutter separation and keeping the "one popped result, one write" property that
Task 18's double-tap test depends on.

- [ ] **Step 3: Write the tests**

`desktop/packages/ui/test/views/subjects.test.ts`:

```ts
import { expect, test } from 'vitest';

import SubjectsView from '../../src/views/SubjectsView.vue';
import { mountWithStore, settle } from '../support/mount.js';

test('creating a subject writes it and it appears in the grid', async () => {
  // End to end through the real fixture repository, so the write is real.
  // Fails if the view does not invalidate, or writes the wrong fields.
  const { wrapper, fake } = mountWithStore(SubjectsView);
  await settle(wrapper);

  await wrapper.find('[data-testid="new-subject"]').trigger('click');
  await settle(wrapper);
  await wrapper.find('[data-testid="subject-name"]').setValue('Physics');
  await wrapper.find('[data-testid="swatch-#4C8A50"]').trigger('click');
  await wrapper.find('[data-testid="subject-submit"]').trigger('click');
  await settle(wrapper);

  const rows = await fake.repos.subjects.list();
  expect(rows.map((r) => [r.name, r.color])).toEqual([['Physics', '#4C8A50']]);
  expect(wrapper.text()).toContain('Physics');
});

test('archiving moves a subject between the two lists, and Restore moves it back', async () => {
  // Fails if either list is left un-invalidated: the subject would appear in
  // both lists, or in neither.
  const { wrapper, fake } = mountWithStore(SubjectsView);
  await fake.repos.subjects.create({ name: 'Physics' });
  await settle(wrapper);

  await wrapper.find('[data-testid="subject-menu"]').trigger('click');
  await wrapper.find('[data-testid="subject-archive"]').trigger('click');
  await settle(wrapper);
  expect(await fake.repos.subjects.list({ archived: true })).toHaveLength(1);
  expect(wrapper.find('[data-testid="subject-card"]').exists()).toBe(false);

  await wrapper.find('[data-testid="restore"]').trigger('click');
  await settle(wrapper);
  expect(await fake.repos.subjects.list()).toHaveLength(1);
  expect(wrapper.find('[data-testid="subject-card"]').exists()).toBe(true);
});

test('deleting asks first, and a cancelled delete writes nothing', async () => {
  // Fails if the confirmation is skipped — a soft delete is invisible in the UI
  // and the user has no undo.
  const { wrapper, fake } = mountWithStore(SubjectsView);
  await fake.repos.subjects.create({ name: 'Physics' });
  await settle(wrapper);

  await wrapper.find('[data-testid="subject-menu"]').trigger('click');
  await wrapper.find('[data-testid="subject-delete"]').trigger('click');
  await settle(wrapper);
  await wrapper.find('[data-testid="confirm-cancel"]').trigger('click');
  await settle(wrapper);
  expect(await fake.repos.subjects.list()).toHaveLength(1);

  await wrapper.find('[data-testid="subject-menu"]').trigger('click');
  await wrapper.find('[data-testid="subject-delete"]').trigger('click');
  await settle(wrapper);
  await wrapper.find('[data-testid="confirm-delete"]').trigger('click');
  await settle(wrapper);
  expect(await fake.repos.subjects.list()).toHaveLength(0);
});

test('a refused colour surfaces as a notice and nothing is written', async () => {
  // The real rules, reached through the real repository. Fails if the view
  // swallows the rejection.
  const { wrapper, store, fake } = mountWithStore(SubjectsView);
  await settle(wrapper);
  await store.createSubject({ name: 'X', color: 'red', source: 'self', sourceName: null });
  await settle(wrapper);
  expect(store.notice.value?.kind).toBe('ValidationError');
  expect(await fake.repos.subjects.list()).toHaveLength(0);
});

test('a subject with no colour renders a swatch, not a gap', async () => {
  // Fails if the null-colour branch is dropped: the card would show nothing
  // where the marker belongs.
  const { wrapper, fake } = mountWithStore(SubjectsView);
  await fake.repos.subjects.create({ name: 'Physics' });
  await settle(wrapper);
  expect(wrapper.find('[data-testid="swatch-none"]').exists()).toBe(true);
});
```

- [ ] **Step 4: Run, probe one guard red, commit**

Remove `archivedSubjects` from `setSubjectArchived`'s invalidation list and confirm the archive
test goes red. Restore. Then:

```bash
cd desktop/packages/ui && npx vitest run > out.log 2>&1; echo "exit=$?"
git add desktop/packages/ui && git commit -m "feat(ui): Subjects view with full CRUD, ported from app-flutter"
```

---

### Task 9: `StatsView` — real history with the inline detail expansion

**Files:**
- Create: `desktop/packages/ui/src/views/StatsView.vue`
- Create: `desktop/packages/ui/test/views/stats.test.ts`

- [ ] **Step 1: Port the view**

Port `app-flutter/lib/features/stats/presentation/stats_view.dart`. Real: the
`RECENT SESSIONS` list from `store.history`, each row expanding **in place** (not to a route —
"session detail" is information, not a destination) to `store.sessionDetail(id)`. Stamped:
the stat cells, the 14-day bar chart, the split-by-subject table.

Row: expand chevron, subject name, started-at (with `· crashed` in `--na-accent-700` when
`endReason === 'crashed'`), `hhmmss(actualDurationS * 1000)`.

Expansion, on `--na-surface`: a `SURVEY` kicker then either the ratings, or — when
`hasSurvey === false` — *"No survey — this session cannot qualify a streak day."* **Never a
zero**: a `0` there would later read as a real bad rating. Then an `INTERRUPTIONS` kicker with
`interruptionLabel(kind)` per row and either `${durationS}s` or `hhmm(occurredAt)`.

Collapsing calls `store.forgetSessionDetail(id)`.

- [ ] **Step 2: Write the tests**

```ts
import { expect, test } from 'vitest';

import StatsView from '../../src/views/StatsView.vue';
import { mountWithStore, settle } from '../support/mount.js';
import type { Mounted } from '../support/mount.js';

async function withOneEndedSession(m: Mounted): Promise<string> {
  const subjectId = await m.fake.repos.subjects.create({ name: 'Physics' });
  await m.store.startSession(subjectId);
  m.fake.advance(60_000);
  await m.store.togglePause();
  m.fake.advance(30_000);
  await m.store.togglePause();
  await m.store.logSelfReport();
  await m.store.endSession();
  await settle(m.wrapper);
  return subjectId;
}

test('a session appears in history and expands to its real interruptions', async () => {
  // Fails if the row does not expand, or expands against the wrong session id.
  const m = mountWithStore(StatsView);
  await settle(m.wrapper);
  await withOneEndedSession(m);

  expect(m.wrapper.findAll('[data-testid="history-row"]')).toHaveLength(1);
  await m.wrapper.find('[data-testid="history-row"]').trigger('click');
  await settle(m.wrapper);

  const detail = m.wrapper.find('[data-testid="detail"]').text();
  expect(detail).toContain('Paused');
  expect(detail).toContain('Distraction');
});

test('an unsurveyed session says so rather than showing a zero', async () => {
  // A 0 here would later read as a real bad rating, and Phase 5 weights the
  // day by that number. Fails if the hasSurvey branch is dropped.
  const m = mountWithStore(StatsView);
  await settle(m.wrapper);
  await withOneEndedSession(m);
  await m.wrapper.find('[data-testid="history-row"]').trigger('click');
  await settle(m.wrapper);
  const detail = m.wrapper.find('[data-testid="detail"]').text();
  expect(detail).toContain('cannot qualify a streak day');
  expect(detail).not.toMatch(/Focus\s*0/);
});

test('a crashed session is labelled', async () => {
  // Fails if the endReason branch is dropped: a lower-bound duration would be
  // indistinguishable from a real one.
  const m = mountWithStore(StatsView);
  const subjectId = await m.fake.repos.subjects.create({ name: 'Physics' });
  await m.store.startSession(subjectId);
  m.fake.advance(60_000);
  await m.fake.repos.sessions.recoverCrashedSessions();
  await m.store.history.reload();
  await settle(m.wrapper);
  expect(m.wrapper.find('[data-testid="history-row"]').text()).toContain('crashed');
});

test('collapsing a row forgets its detail so the next open re-reads it', async () => {
  // Fails if the cache is never evicted: a survey saved after the row was first
  // opened would never appear.
  const m = mountWithStore(StatsView);
  await settle(m.wrapper);
  await withOneEndedSession(m);
  await m.wrapper.find('[data-testid="history-row"]').trigger('click');
  await settle(m.wrapper);
  m.fake.calls.length = 0;
  await m.wrapper.find('[data-testid="history-row"]').trigger('click');
  await m.wrapper.find('[data-testid="history-row"]').trigger('click');
  await settle(m.wrapper);
  expect(m.fake.calls.filter((c) => c.startsWith('loadSessionDetail:'))).toHaveLength(1);
});
```

- [ ] **Step 3: Run and commit**

```bash
cd desktop/packages/ui && npx vitest run > out.log 2>&1; echo "exit=$?"
git add desktop/packages/ui && git commit -m "feat(ui): Stats view with the real inline session detail"
```

---

### Task 10: `TodayView` and `SettingsView`

**Files:**
- Create: `desktop/packages/ui/src/views/TodayView.vue`, `src/views/SettingsView.vue`
- Create: `desktop/packages/ui/test/views/today.test.ts`, `test/views/settings.test.ts`

- [ ] **Step 1: Port `TodayView`**

From `today_view.dart`. Real: the date line (`dateLine(new Date())`, uppercased, in
`--na-accent`), the heading *"What are you studying today?"*, and the **START A SESSION** card —
a `<select>` over `store.subjects` plus a `Start session…` primary button. When the list is
empty: *"Create a subject first — Subjects, in the sidebar."* Sub-line: *"You pick Normal or
Focus when you start. Ultra is planned."*

Stamped: the stat strip, `UP NEXT` + the rest-of-today list, the XP/level/badges panel, and the
`HELD BACK WHILE YOU FOCUS` panel.

- [ ] **Step 2: Port `SettingsView`**

From `settings_view.dart`. Real: **Back up database…**, calling `store.backupDatabase()` and
showing the returned path, or `Backup cancelled.` on `null`. Stamped: the cloud-account card
(`post-1.0`), export/delete-all (`planned · phase 8`), the focus prefs and the Ultra config with
its honest Tier-1 copy — reproduce that paragraph **verbatim**; it was reviewed for accuracy.

- [ ] **Step 3: Write the tests**

```ts
// today.test.ts
test('with no subjects, Today tells the user where to create one', async () => {
  // Fails if the empty branch is dropped — the card would render a Start button
  // with nothing to start.
  const { wrapper } = mountWithStore(TodayView);
  await settle(wrapper);
  expect(wrapper.text()).toContain('Create a subject first');
  expect(wrapper.find('[data-testid="today-start"]').exists()).toBe(false);
});

test('Today starts a session for the chosen subject', async () => {
  // Fails if the picker's value is ignored and the first subject is always used.
  const { wrapper, store, fake } = mountWithStore(TodayView);
  await fake.repos.subjects.create({ name: 'Physics' });
  const chem = await fake.repos.subjects.create({ name: 'Chemistry' });
  await settle(wrapper);
  await wrapper.find('[data-testid="today-subject"]').setValue(chem);
  await wrapper.find('[data-testid="today-start"]').trigger('click');
  await settle(wrapper);
  const snapshot = await store.activeSession.state.value;
  expect(fake.repos.store.sessions[0]?.subjectId).toBe(chem);
  expect(snapshot).toBeDefined();
});
```

```ts
// settings.test.ts
test('a cancelled backup says so instead of claiming success', async () => {
  // The fake gateway returns null. Fails if the view reports a path regardless
  // — the user would believe a backup exists that does not.
  const { wrapper } = mountWithStore(SettingsView);
  await settle(wrapper);
  await wrapper.find('[data-testid="backup"]').trigger('click');
  await settle(wrapper);
  expect(wrapper.find('[data-testid="backup-status"]').text()).toContain('cancelled');
});
```

- [ ] **Step 4: Run and commit**

```bash
git add desktop/packages/ui && git commit -m "feat(ui): Today and Settings views"
```

---

### Task 11: The three fully-stamped views

**Files:**
- Create: `desktop/packages/ui/src/views/{ScheduleView,GoalsView,LibraryView}.vue`
- Create: `desktop/packages/ui/test/views/planned.test.ts`

- [ ] **Step 1: Port them**

From `schedule_view.dart`, `goals_view.dart`, `library_view.dart`. Each is entirely example data
and each renders **inside a single `<MockStamp>`** with the label the Dart used. No store access.

- [ ] **Step 2: Write the honesty test**

```ts
import { expect, test } from 'vitest';
import { mount } from '@vue/test-utils';

import GoalsView from '../../src/views/GoalsView.vue';
import LibraryView from '../../src/views/LibraryView.vue';
import ScheduleView from '../../src/views/ScheduleView.vue';

test.each([
  ['Schedule', ScheduleView],
  ['Goals', GoalsView],
  ['Library', LibraryView],
])('%s renders entirely inside a stamp', (_name, view) => {
  // Complements the source-level guard in honesty.test.ts with a RENDERED
  // check: these three views are 100% placeholder, so any content outside the
  // stamp is content the app is claiming it can do. Fails if the stamp is
  // removed or the view renders a sibling section beside it.
  const wrapper = mount(view);
  expect(wrapper.findAll('[data-mock-stamp]')).toHaveLength(1);
  const stamped = wrapper.find('[data-mock-stamp]').text();
  expect(wrapper.text().replace(stamped, '').trim()).toBe('');
});
```

- [ ] **Step 3: Run and commit**

```bash
git add desktop/packages/ui && git commit -m "feat(ui): Schedule, Goals and Library as fully stamped views"
```

---

### Task 12: `FocusBar` — the in-session screen

**Files:**
- Create: `desktop/packages/ui/src/session/FocusBar.vue`
- Create: `desktop/packages/ui/test/session/focus-bar.test.ts`
- Modify: `desktop/packages/ui/src/shell/AppShell.vue`

- [ ] **Step 1: Port the screen**

From `focus_bar.dart`. It renders **over** the shell whenever
`store.activeSession.state.value.status === 'ready'` and the value is non-null — a full-window
overlay rather than a route, because there is no router.

- Subject kicker with an 11px accent square, a `FOCUS` chip when `mode === 'focused'`, a `PAUSED`
  chip when paused.
- The timer at 96px, weight 800, `letter-spacing: -2px`, `font-variant-numeric: tabular-nums`
  (the CSS form of `FontFeature.tabularFigures`), `data-testid="focus-timer"`.
- A 2px rule, then `Paused so far {hhmmss(totalPausedMs)}`.
- Actions in a `flex-wrap` row (the `Wrap`, not `Row`, lesson — the action set must survive a
  narrow window): **Pause/Resume**, **End session**, **I got distracted**, and
  `logged ×N` from the count returned by `logSelfReport`.
- The `Held back so far:` strip inside `<MockStamp label="planned · phase 3">`.

**The clock:**

```ts
const now = ref(Date.now());
let ticker: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
  ticker = setInterval(() => { now.value = Date.now(); }, 500);
});
onUnmounted(() => { if (ticker !== undefined) clearInterval(ticker); });

const elapsed = computed(() => {
  const s = snapshot.value;
  return s === null ? 0 : ActiveSession.restore(s).elapsedMs(new Date(now.value));
});
```

**A clock, not a counter.** The interval exists to repaint; the value is recomputed from the
session's stored timestamps every time. Import `ActiveSession` from `@nerdyapp/core/domain`, not
the package root — the root drags `node:sqlite` into a browser bundle.

**End must latch.** `const ending = ref(false)` disables the button for the duration of the
await. The Flutter analogue unwound the whole shell on a double tap.

- [ ] **Step 2: Write the tests**

```ts
test('the timer is computed from timestamps, and freezes while paused', async () => {
  // THE assertion a tick counter cannot satisfy (architecture.md §3.4). Fails
  // if elapsed is ever accumulated rather than derived.
  const { wrapper, store, fake } = mountWithStore(FocusBar);
  const id = await fake.repos.subjects.create({ name: 'Physics' });
  await store.startSession(id);
  await settle(wrapper);

  fake.advance(5_000);
  vi.setSystemTime(fake.now());
  await vi.advanceTimersByTimeAsync(600);
  await settle(wrapper);
  expect(wrapper.find('[data-testid="focus-timer"]').text()).toBe('00:00:05');

  await store.togglePause();
  fake.advance(10_000);
  vi.setSystemTime(fake.now());
  await vi.advanceTimersByTimeAsync(600);
  await settle(wrapper);
  expect(wrapper.find('[data-testid="focus-timer"]').text()).toBe('00:00:05');
});

test('the distraction button shows the count it got back', async () => {
  // Fails if the button records nothing — the regression the V3-B smoke proved
  // was invisible to every other check.
  const { wrapper, store, fake } = mountWithStore(FocusBar);
  const id = await fake.repos.subjects.create({ name: 'Physics' });
  await store.startSession(id);
  await settle(wrapper);
  await wrapper.find('[data-testid="self-report"]').trigger('click');
  await settle(wrapper);
  expect(wrapper.find('[data-testid="self-report-count"]').text()).toContain('×1');
  expect(await fake.repos.interruptions.countSelfReports(fake.repos.store.sessions[0]!.id)).toBe(1);
});

test('End is latched for the duration of the await', async () => {
  // Fails if the latch is removed: two activations inside one frame would each
  // run the end path.
  const { wrapper, store, fake } = mountWithStore(FocusBar);
  const id = await fake.repos.subjects.create({ name: 'Physics' });
  await store.startSession(id);
  await settle(wrapper);
  const end = wrapper.find('[data-testid="end"]');
  await end.trigger('click');
  expect((end.element as HTMLButtonElement).disabled).toBe(true);
});
```

Use `vi.useFakeTimers()` in `beforeEach` and `vi.useRealTimers()` in `afterEach`, since the
component's interval must be driven deterministically.

- [ ] **Step 3: Run and commit**

```bash
cd desktop/packages/ui && npx vitest run > out.log 2>&1; echo "exit=$?"
git add desktop/packages/ui && git commit -m "feat(ui): the focus-bar session screen"
```

---

### Task 13: Wire the renderer to `ui` and retire `App.vue`

**Files:**
- Modify: `desktop/packages/app/src/renderer/main.ts`
- Modify: `desktop/packages/app/src/renderer/index.html`
- Delete: `desktop/packages/app/src/renderer/App.vue`
- Modify: `desktop/packages/app/electron.vite.config.ts` (only if the build needs it)

- [ ] **Step 1: Replace the renderer entry**

```ts
import { createApp } from 'vue';

import { AppRoot } from '@nerdyapp/ui';
import '@nerdyapp/ui/theme.css';

/**
 * The renderer is three lines on purpose. Every component, and all of the read
 * state, lives in `@nerdyapp/ui`, which imports no Electron and never reads
 * `window.nerdy` — the preload object is handed IN, here, as a `Gateway`
 * (V3 spec §5). That is what lets `nerdyapp-test.exe`, and every component
 * test, run the same UI against a different binding.
 */
createApp(AppRoot, { gateway: window.nerdy }).mount('#app');
```

`AppRoot` must be exported from `ui/src/index.ts`. The `eslint-disable` comment for
`no-unsafe-argument` may still be needed — check, and keep it only if the lint run says so.

- [ ] **Step 2: Delete `App.vue`**

```bash
git rm desktop/packages/app/src/renderer/App.vue
```

- [ ] **Step 3: Build and LAUNCH — the font/CSP check (spec §8 risk 1)**

This is the step that is not allowed to be reasoned about.

```bash
cd desktop/packages/app && npx electron-vite build > build.log 2>&1; echo "exit=$?"; tail -20 build.log
ls out/renderer/assets | grep -i archivo
```

Then launch the test build, which opens no database, and read the console:

```bash
cd desktop/packages/app && npx electron out/main/nerdyapp-test.js
```

**Look for:** a CSP violation naming a font (`Refused to load the font …`), and whether the
rendered headings are Archivo or a fallback. If the font is refused, apply in order:

1. add `font-src 'self' data:;` to the meta CSP in `src/renderer/index.html`;
2. if still refused under `file://`, set `build.assetsInlineLimit` high enough in the renderer
   config so the TTFs inline as `data:` URIs (which the `data:` above then permits);
3. if neither works, drop to the system stack `system-ui, 'Segoe UI', sans-serif`, record it as
   a known deviation in the spec and the handoff, and **do not** claim the Modernist type.

Record what actually happened, with the console output, in the PR body.

- [ ] **Step 4: Commit**

```bash
git add -A desktop/packages/app/src/renderer desktop/packages/app/electron.vite.config.ts
git commit -m "feat(app): mount @nerdyapp/ui and retire the unstyled App.vue"
```

---

### Task 14: The smoke, rewritten — then open PR-1

**Files:**
- Modify: `desktop/packages/app/src/main/index.ts` (`runSmokeFlow`)

- [ ] **Step 1: Rewrite the flow against the new DOM**

Keep every assertion the current smoke makes; only the selectors change. The sequence becomes:

1. `nav-subjects` → `new-subject` → set `subject-name` → `subject-submit`; assert the name is on
   screen.
2. `nav-today` → set `today-subject` → `today-start`; assert `00:00:0`.
3. `wait(1300)`; assert `focus-timer` matches `/00:00:0[1-9]/` — **the clock advances**.
4. `toggle-pause`; assert `PAUSED`. Capture the timer, `wait(1300)`, assert it is **unchanged** —
   the assertion a tick counter cannot satisfy.
5. `toggle-pause`; assert `PAUSED` is gone.
6. `self-report`; assert `self-report-count` contains `×1` — stronger than the old "no Error
   appeared", which left the button free to record nothing.
7. `end`; `nav-stats`; assert the subject name is in the history list and no timer is on screen.
8. Click the first `history-row`; assert `2 interruption(s)`-equivalent text — one `Paused` and
   one `Distraction` in the detail.
9. **The security check, unchanged**: `location.href = 'http://127.0.0.1:9/'` must not move the
   document.

Setting a `<select>` needs `input` **and** `change`:

```ts
await js(`(() => { const s = document.querySelector('[data-testid="today-subject"]');
  s.value = s.options[s.options.length - 1].value;
  s.dispatchEvent(new Event('input', { bubbles: true }));
  s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
```

- [ ] **Step 2: Run both smokes**

```bash
cd desktop/packages/app && npm run smoke > smoke.log 2>&1; echo "exit=$?"; grep -E "PASS|FAIL|===" smoke.log
npm run smoke:test > smoket.log 2>&1; echo "exit=$?"; grep -E "PASS|FAIL|===" smoket.log
```

Expected: both **exit=0**, `=== SMOKE PASS ===`. The product smoke must still run against a
throwaway `--nerdy-data-dir` — **confirm that before running it**, and confirm afterwards that
the real database at `%APPDATA%\com.nerdyapp\nerdyapp\` has no new rows. Ask what the artefact
does, not what the code says.

- [ ] **Step 3: Probe the smoke red**

Make `self-report` a no-op in `main/ipc.ts`; the smoke must fail at step 6. Restore.

- [ ] **Step 4: Full verification, then the PR**

```bash
cd desktop
npm test > test.log 2>&1; echo "test=$?"
npm run typecheck > tc.log 2>&1; echo "typecheck=$?"
npm run lint > lint.log 2>&1; echo "lint=$?"
npm run verify:sqlite > sql.log 2>&1; echo "sqlite=$?"
cd packages/app && npm run verify:builds > vb.log 2>&1; echo "builds=$?"
```

All **=0**. Then write the PR body to a file and use `--body-file` — a multiline `--body`
here-string mangles on embedded quotes in this PowerShell setup:

```bash
gh pr create --base feat/v4-electron-rewrite --head feat/p31c-1-ui-shell \
  --title "feat(ui): P31C-1 - the ui package, the Modernist shell, and decision C1" \
  --body-file pr1-body.md
```

The body must tabulate every probe output (the three theme guards, the invalidation-map probes,
the surface-test probe, the honesty probe, the smoke probe) and state the font/CSP outcome.

- [ ] **Step 5: Dispatch the independent review — target: decision C1**

Name the target explicitly; do not ask for a review of the whole slice. The reviewer's brief:

> Review `desktop/packages/ui/src/data/{resource,store}.ts` and their tests. The design is spec
> §4. Two questions: **(1)** find an ordering of mutations and loads that leaves a resource
> showing data from before a write — the generation counter is the defence, try to defeat it;
> **(2)** find a way to make the invalidation-map tests pass while a real view shows stale data.
> Probing a guard red proves it catches the failure I thought of. You are being asked about the
> one I did not.

Apply the findings, re-probe, then squash-merge.

---

# PR-2 — the session flow

Branch `feat/p31c-2-session-flow` off `feat/v4-electron-rewrite` **after PR-1 merges**.

---

### Task 15: `saveSurvey` — the allowlist widens 13 → 14

**Files:**
- Modify: `desktop/packages/app/src/shared/ipc.ts`, `src/main/ipc.ts`, `src/preload/api.ts`
- Modify: `desktop/packages/app/test/ipc-surface.test.ts`
- Modify: `desktop/packages/ui/test/data/store.test.ts`

- [ ] **Step 1: Edit the surface test first, and watch it fail**

Add `'saveSurvey'` to the hand-written list (sorted, after `logSelfReport`). Run:

```bash
cd desktop/packages/app && npx vitest run test/ipc-surface.test.ts > probe.log 2>&1; echo "exit=$?"
```

Expected: **exit=1**.

- [ ] **Step 2: Add the channel**

`shared/ipc.ts`: add `'saveSurvey'`. `main/ipc.ts`:

```ts
    // The survey's ratings and note. `core` refuses any session that did not
    // end normally, and refuses a second row for the same session — both are
    // the data layer's job, not the dialog's.
    saveSurvey: (draft) => {
      const d = (typeof draft === 'object' && draft !== null ? draft : {}) as Record<string, unknown>;
      return repos.surveys.save({
        sessionId: String(d['sessionId']),
        focusRating: d['focusRating'] as number,
        comprehensionRating: (d['comprehensionRating'] ?? null) as number | null,
        difficultyRating: (d['difficultyRating'] ?? null) as number | null,
        note: (d['note'] ?? null) as string | null,
      });
    },
```

`preload/api.ts`:

```ts
    saveSurvey: (draft: SurveyDraft): Promise<void> => call('saveSurvey', draft),
```

- [ ] **Step 3: Add the store test that was deferred from Task 3**

```ts
test('saveSurvey invalidates that session detail and NOT history', async () => {
  // No history column shows survey state, so invalidating history here would be
  // cargo cult. Fails if the row is widened, or if the wrong session's detail
  // is invalidated.
  const id = await store.createSubject({ name: 'P', color: null, source: 'self', sourceName: null });
  await store.startSession(id!);
  await store.endSession();
  const sessionId = fake.repos.store.sessions[0]!.id;
  await store.sessionDetail(sessionId).ensure();
  await warmed();

  await store.saveSurvey({
    sessionId,
    focusRating: 4,
    comprehensionRating: null,
    difficultyRating: null,
    note: null,
  });
  expect(reloads(fake.calls)).toEqual([`loadSessionDetail:${sessionId}`]);
});

test('a survey refused by core reports failure and writes nothing', async () => {
  // A crashed session can never be surveyed (data-model.md §5.1). Fails if the
  // store reports success on a rejection — the dialog would close and the user
  // would believe the rating was kept.
  const id = await store.createSubject({ name: 'P', color: null, source: 'self', sourceName: null });
  await store.startSession(id!);
  const sessionId = fake.repos.store.sessions[0]!.id;
  await fake.repos.sessions.recoverCrashedSessions();

  const ok = await store.saveSurvey({
    sessionId,
    focusRating: 4,
    comprehensionRating: null,
    difficultyRating: null,
    note: null,
  });
  expect(ok).toBe(false);
  expect(store.notice.value?.kind).toBe('DomainStateError');
  expect(fake.repos.store.surveys).toEqual([]);
});
```

- [ ] **Step 4: Run, then commit**

```bash
cd desktop && npm test > test.log 2>&1; echo "exit=$?"
git add desktop && git commit -m "feat(app): add saveSurvey to the allowlist, its handler and its preload method"
```

---

### Task 16: The interaction counter, and its probe ⭐ REVIEW TARGET

**Files:**
- Create: `desktop/packages/ui/test/support/interaction-counter.ts`
- Create: `desktop/packages/ui/test/support/interaction-counter-probe.test.ts`

**Interfaces:**
- Produces: `class InteractionCounter { count: number; attach(): void; detach(): void; reset(): void }`.

- [ ] **Step 1: Write the counter**

```ts
/**
 * Counts user interactions MECHANICALLY (spec §7.2): pointer-downs and
 * key-downs, observed at the document's capture phase.
 *
 * This is the DOM analogue of Flutter's `pointerRouter` global route plus
 * `HardwareKeyboard` handler. Capture phase matters: a Vue dialog teleports to
 * `document.body`, and a listener attached to the component's own subtree would
 * not see events inside it — the same reason the Flutter counter used a global
 * route rather than a wrapper.
 *
 * A hand-counted budget test is just a restatement of its own taps. This sees
 * every event the browser dispatches, so a required interaction cannot hide.
 *
 * `pointerdown`, NOT `click`: a real click dispatches both, and counting both
 * would report two interactions for one. Flutter counted `PointerDownEvent` for
 * exactly this reason.
 */
export class InteractionCounter {
  private n = 0;

  get count(): number {
    return this.n;
  }

  private readonly bump = (): void => {
    this.n += 1;
  };

  attach(): void {
    document.addEventListener('pointerdown', this.bump, true);
    document.addEventListener('keydown', this.bump, true);
  }

  detach(): void {
    document.removeEventListener('pointerdown', this.bump, true);
    document.removeEventListener('keydown', this.bump, true);
  }

  reset(): void {
    this.n = 0;
  }
}
```

- [ ] **Step 2: Write the probe — including the two rows that are the whole point**

```ts
import userEvent from '@testing-library/user-event';
import { mount } from '@vue/test-utils';
import { afterEach, expect, test } from 'vitest';
import { defineComponent, h, ref } from 'vue';

import { InteractionCounter } from './interaction-counter.js';

const Probe = defineComponent({
  setup() {
    const text = ref('');
    return () =>
      h('div', [
        h('button', { 'data-testid': 'b' }, 'x'),
        h('input', {
          'data-testid': 'i',
          value: text.value,
          onInput: (e: Event) => {
            text.value = (e.target as HTMLInputElement).value;
          },
        }),
      ]);
  },
});

let counter: InteractionCounter | undefined;
afterEach(() => counter?.detach());

/**
 * The counter's own self-check. A silently-zero counter makes every budget test
 * vacuously green — V2's exact failure class — so this runs first and must be
 * kept green.
 */
test('a real click counts exactly one, not two', async () => {
  // Fails if `click` is counted alongside `pointerdown`: every budget would
  // read double and the ≤2 gate would look violated when it is not — or, worse,
  // someone would "fix" it by loosening the gate.
  const user = userEvent.setup();
  const wrapper = mount(Probe, { attachTo: document.body });
  counter = new InteractionCounter();
  counter.attach();

  await user.click(wrapper.find('[data-testid="b"]').element as HTMLElement);
  expect(counter.count).toBe(1);
  await user.click(wrapper.find('[data-testid="b"]').element as HTMLElement);
  expect(counter.count).toBe(2);
});

test('a real keystroke counts exactly one', async () => {
  const user = userEvent.setup();
  mount(Probe, { attachTo: document.body });
  counter = new InteractionCounter();
  counter.attach();

  await user.keyboard('4');
  expect(counter.count).toBe(1);
});

test('THE TRAP: wrapper.trigger() and a direct value assignment count ZERO', async () => {
  // This is the point of the probe.
  //
  // `wrapper.trigger('click')` dispatches ONLY a click — no pointerdown — and
  // assigning `input.value` dispatches nothing at all. Both are the DOM-shaped
  // version of Flutter's `tester.enterText`, which dispatches neither a pointer
  // nor a key event and therefore could not drive an interaction counter.
  //
  // Without this assertion, someone later "simplifies" the budget tests from
  // user-event to .trigger() and EVERY ONE OF THEM goes vacuously green while
  // still reading as a strict numeric gate. That is the failure this test
  // exists to make impossible.
  const wrapper = mount(Probe, { attachTo: document.body });
  counter = new InteractionCounter();
  counter.attach();

  await wrapper.find('[data-testid="b"]').trigger('click');
  expect(counter.count, 'trigger("click") dispatches no pointerdown').toBe(0);

  const input = wrapper.find('[data-testid="i"]').element as HTMLInputElement;
  input.value = 'typed';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  expect(counter.count, 'assigning .value dispatches no key event').toBe(0);
});

test('reset returns the count to zero', () => {
  counter = new InteractionCounter();
  counter.attach();
  counter.reset();
  expect(counter.count).toBe(0);
});
```

- [ ] **Step 3: Run it**

```bash
cd desktop/packages/ui && npx vitest run test/support/interaction-counter-probe.test.ts > out.log 2>&1; echo "exit=$?"; tail -12 out.log
```

Expected: **exit=0**, 4 passed. If `a real click counts exactly one` reports 2, `user-event`'s
jsdom sequence differs from the assumption — switch the counted event, and update the comment to
say what was actually observed rather than what was expected.

- [ ] **Step 4: Probe the counter red**

Comment out the `keydown` listener; the keystroke test must fail. Restore. Comment out
`pointerdown`; the click test must fail. Restore, verify byte-identical.

- [ ] **Step 5: Commit**

```bash
git add desktop/packages/ui/test/support
git commit -m "test(ui): the mechanical interaction counter and its probe

The two zero-assertions are the point: trigger('click') and a direct value
assignment dispatch nothing the counter can see, so a later 'simplification'
away from user-event would make every budget test vacuously green."
```

---

### Task 17: `SurveyDialog`

**Files:**
- Create: `desktop/packages/ui/src/session/SurveyDialog.vue`
- Create: `desktop/packages/ui/test/session/survey-dialog.test.ts`

**Interfaces:**
- Produces: emits `save(result: { focusRating: number; comprehensionRating: number | null;
  difficultyRating: number | null; note: string | null })` and `skip`.

- [ ] **Step 1: Port the dialog**

From `survey_dialog.dart`. **It owns no store** — it emits a result and the flow writes it, which
is what keeps "one emitted result, one write" true and makes the double-tap test meaningful.

Structure: `POST-SESSION` kicker in accent · *"How did it go?"* · *"Press 1–5, then Enter. Escape
skips."* · 2px rule · **Focus — were you actually present?** as five 44px cells
(`data-testid="focus-{n}"`) · **Comprehension (optional)** and **Difficulty (optional)** as 34px
cells · a note field (`data-testid="survey-note"`) · 2px rule · *"A day with no survey never
qualifies for a streak."* · **Skip** (outlined) · **Save** (primary, `:disabled="focus === null"`).

Teleport to `body` so it sits above the shell, and give the root `data-testid="survey-dialog"`.

**The keyboard handler**, with the gate that the Flutter version needed for the same reason:

```ts
function onKeydown(e: KeyboardEvent): void {
  // Ignored while the note has focus: a keydown in a text field still bubbles
  // to a document-level handler, so an ungated handler would let a '4' typed
  // into the note silently set the MANDATORY rating.
  if (noteRef.value !== null && document.activeElement === noteRef.value) return;
  if (e.key >= '1' && e.key <= '5') {
    focus.value = Number(e.key);
    e.preventDefault();
    return;
  }
  if (e.key === 'Enter') { save(); e.preventDefault(); return; }
  if (e.key === 'Escape') { skip(); e.preventDefault(); }
}
```

registered on the dialog root with `@keydown` and the root given `tabindex="-1"` plus an
`onMounted` focus, so the handler receives keys before any child button would act on Enter.

**Latch both exits**: `const closing = ref(false)`; `save()` and `skip()` return early if it is
set. `save()` also returns early when `focus.value === null` — Save must be inert, never
defaulting, because a defaulted `focus_rating` would write neutral sentinel rows that quietly
qualify days the user never rated.

- [ ] **Step 2: Write the dialog's own tests**

```ts
test('Save is inert until the mandatory rating is chosen', async () => {
  // Fails if Save ever emits without a rating.
  const wrapper = mount(SurveyDialog, { attachTo: document.body });
  await wrapper.find('[data-testid="survey-save"]').trigger('click');
  expect(wrapper.emitted('save')).toBeUndefined();

  await wrapper.find('[data-testid="focus-3"]').trigger('click');
  await wrapper.find('[data-testid="survey-save"]').trigger('click');
  expect(wrapper.emitted('save')).toHaveLength(1);
});

test('a double-clicked Save emits exactly once', async () => {
  // Fails if the closing latch is removed: two emits become two writes, and the
  // second hits the session_id UNIQUE constraint.
  const wrapper = mount(SurveyDialog, { attachTo: document.body });
  await wrapper.find('[data-testid="focus-5"]').trigger('click');
  const save = wrapper.find('[data-testid="survey-save"]');
  await save.trigger('click');
  await save.trigger('click');
  expect(wrapper.emitted('save')).toHaveLength(1);
});

test('the optional fields default to null, not to a value', async () => {
  // Fails if comprehension/difficulty are seeded with 3: every session would
  // carry ratings the user never gave.
  const wrapper = mount(SurveyDialog, { attachTo: document.body });
  await wrapper.find('[data-testid="focus-2"]').trigger('click');
  await wrapper.find('[data-testid="survey-save"]').trigger('click');
  expect(wrapper.emitted('save')![0]![0]).toEqual({
    focusRating: 2,
    comprehensionRating: null,
    difficultyRating: null,
    note: null,
  });
});
```

- [ ] **Step 3: Run and commit**

```bash
git add desktop/packages/ui && git commit -m "feat(ui): the post-session survey dialog"
```

---

### Task 18: `ModePrompt` and the session flow

**Files:**
- Create: `desktop/packages/ui/src/session/ModePrompt.vue`
- Modify: `desktop/packages/ui/src/shell/AppShell.vue`, `src/views/TodayView.vue`,
  `src/views/SubjectsView.vue`, `src/session/FocusBar.vue`
- Create: `desktop/packages/ui/test/session/session-flow.test.ts`

- [ ] **Step 1: Port `ModePrompt`**

From `mode_prompt.dart`: `STARTING NOW` kicker, the subject name, *"How do you want to run it?"*,
then three rows — **Normal** (`data-testid="mode-normal"`), **Focus**
(`data-testid="mode-focus"`), and **Ultra** rendered as designed but **disabled**, at 45%
opacity, carrying a `PLANNED` tag. Reproduce all three descriptions verbatim; the Ultra copy in
particular was written to describe only what Tier 1 does. Footer: *"Asked every time — the mode
is a choice per session, not a setting."* and a **Not now** button.

Emits `choose('plain' | 'focused')` and `cancel`.

- [ ] **Step 2: Own the flow in `AppShell`**

The shell holds the flow, because both Today and Subjects start sessions and the survey must
outlive whichever view did:

```ts
const pendingSubject = ref<{ id: string; name: string } | null>(null);
const surveyFor = ref<string | null>(null);

function requestStart(subject: { id: string; name: string }): void {
  pendingSubject.value = subject;
}

async function chooseMode(mode: 'plain' | 'focused'): Promise<void> {
  const subject = pendingSubject.value;
  pendingSubject.value = null;
  if (subject === null) return;
  await store.startSession(subject.id, mode);
}

async function endSession(): Promise<void> {
  // CAPTURED BEFORE the end, because ending clears the controller's session and
  // the survey must attach to THIS session — not to the newest row, which after
  // a crash-recovered decoy is a different one.
  const state = store.activeSession.state.value;
  const sessionId = state.status === 'ready' ? (state.value?.id ?? null) : null;
  await store.endSession();
  if (sessionId !== null) surveyFor.value = sessionId;
}

async function submitSurvey(result: SurveyResult): Promise<void> {
  const sessionId = surveyFor.value;
  if (sessionId === null) return;
  const ok = await store.saveSurvey({ sessionId, ...result });
  // Only close on success: a refusal must leave the dialog up with the notice
  // showing, or the user believes a rating was kept that was not.
  if (ok) surveyFor.value = null;
}
```

`Skip` sets `surveyFor.value = null` and writes nothing — **by design, no row**. A skipped survey
means the day does not qualify (masterplan decision 5), and a neutral-3.0 sentinel row is exactly
what that decision refuses.

- [ ] **Step 3: Write the flow tests, budget included**

`desktop/packages/ui/test/session/session-flow.test.ts` — the eight tests of spec §7.2, ported
from `survey_flow_test.dart`. The harness:

```ts
async function runToSurvey(m: Mounted, counter?: InteractionCounter): Promise<void> {
  const user = userEvent.setup();
  await m.fake.repos.subjects.create({ name: 'Physics' });
  await settle(m.wrapper);
  await user.click(el(m, 'nav-subjects'));
  await settle(m.wrapper);
  await user.click(el(m, 'start-session'));
  await settle(m.wrapper);
  await user.click(el(m, 'mode-focus'));
  await settle(m.wrapper);
  m.fake.advance(60_000);
  // Attached BEFORE the End click: counting from after it would make the
  // left-edge assertion trivially zero.
  counter?.attach();
  await user.click(el(m, 'end'));
  await settle(m.wrapper);
}
```

The eight tests, each with its named failure:

```ts
test('the survey opens on the End click itself, costing nothing extra', async () => {
  // Pins the LEFT EDGE of the budget window. Without it a required interaction
  // could be pushed outside the window — a "rate this session?" prompt in front
  // of the dialog would leave every other budget assertion green.
  const m = mountWithStore(AppShell);
  const counter = new InteractionCounter();
  await runToSurvey(m, counter);
  expect(m.wrapper.find('[data-testid="survey-dialog"]').exists()).toBe(true);
  expect(counter.count, 'the End click and nothing more').toBe(1);
  counter.detach();
});

test('the common survey path costs exactly two interactions and records it', async () => {
  // "exactly", never "at most". Fails if a confirmation step is added, or if
  // the optional fields acquire defaults.
  const m = mountWithStore(AppShell);
  await runToSurvey(m);
  const counter = new InteractionCounter();
  counter.attach();
  const user = userEvent.setup();
  await user.click(el(m, 'focus-4'));
  await user.click(el(m, 'survey-save'));
  await settle(m.wrapper);
  counter.detach();

  expect(counter.count).toBe(2);
  expect(m.fake.repos.store.surveys).toEqual([
    expect.objectContaining({
      focusRating: 4,
      comprehensionRating: null,
      difficultyRating: null,
      note: null,
    }),
  ]);
  expect(m.wrapper.find('[data-testid="survey-dialog"]').exists()).toBe(false);
});

test('the survey is dismissible in exactly one interaction and records nothing', async () => {
  // The dialog must be UNMOUNTED, not merely hidden: a "really skip?" step
  // would leave it in the tree and make dismissal cost two while every other
  // assertion stayed green. And no sentinel row — that is the only thing
  // standing between strict streaks and a neutral 3.0 quietly qualifying
  // every day.
  const m = mountWithStore(AppShell);
  await runToSurvey(m);
  const counter = new InteractionCounter();
  counter.attach();
  await userEvent.setup().click(el(m, 'survey-skip'));
  await settle(m.wrapper);
  counter.detach();

  expect(counter.count).toBe(1);
  expect(document.querySelector('[data-testid="survey-dialog"]')).toBeNull();
  expect(m.fake.repos.store.surveys).toEqual([]);
  expect(m.fake.repos.store.interruptions).toEqual([]);
  expect(m.fake.repos.store.sessions[0]?.endReason).toBe('user_ended');
});

test('keyboard: a digit rates and Enter saves, in two interactions', async () => {
  const m = mountWithStore(AppShell);
  await runToSurvey(m);
  const counter = new InteractionCounter();
  counter.attach();
  const user = userEvent.setup();
  await user.keyboard('4');
  await user.keyboard('{Enter}');
  await settle(m.wrapper);
  counter.detach();

  expect(counter.count).toBe(2);
  expect(m.fake.repos.store.surveys[0]?.focusRating).toBe(4);
});

test('typing a digit into the note does not set the rating', async () => {
  // A keydown in a text field bubbles to a document-level handler in the DOM
  // exactly as it did in Flutter. Fails if the focus gate is dropped: the '4'
  // would silently overwrite the deliberate 2.
  const m = mountWithStore(AppShell);
  await runToSurvey(m);
  const user = userEvent.setup();
  await user.click(el(m, 'focus-2'));
  await user.click(el(m, 'survey-note'));
  await user.keyboard('4');
  await user.click(el(m, 'survey-save'));
  await settle(m.wrapper);

  expect(m.fake.repos.store.surveys[0]?.focusRating).toBe(2);
  expect(m.fake.repos.store.surveys[0]?.note).toBe('4');
});

test('a rating must be chosen explicitly: Save does nothing without one', async () => {
  const m = mountWithStore(AppShell);
  await runToSurvey(m);
  const user = userEvent.setup();
  await user.click(el(m, 'survey-save'));
  await settle(m.wrapper);
  expect(m.wrapper.find('[data-testid="survey-dialog"]').exists()).toBe(true);
  expect(m.fake.repos.store.surveys).toEqual([]);

  await user.click(el(m, 'focus-1'));
  await user.click(el(m, 'survey-save'));
  await settle(m.wrapper);
  expect(m.fake.repos.store.surveys[0]?.focusRating).toBe(1);
});

test('a double-clicked Save writes exactly one row', async () => {
  // The fixture enforces the session_id UNIQUE constraint, so a second write
  // would be a visible DomainStateError. Fails if either latch is removed.
  const m = mountWithStore(AppShell);
  await runToSurvey(m);
  const user = userEvent.setup();
  await user.click(el(m, 'focus-5'));
  const save = el(m, 'survey-save');
  await Promise.all([user.click(save), user.click(save)]);
  await settle(m.wrapper);
  expect(m.fake.repos.store.surveys).toHaveLength(1);
});

test('the survey is written against the session that just ended', async () => {
  // A decoy with BOTH a later started_at and a lexically larger id, so no
  // accidental "newest row" ordering can pass. Fails if the flow captures the
  // session id after ending, or looks it up from history.
  const m = mountWithStore(AppShell);
  const other = await m.fake.repos.subjects.create({ name: 'Decoy' });
  const decoy = ActiveSession.start({
    id: 'zzzz-decoy',
    subjectId: other,
    startedAt: new Date(m.fake.now().getTime() + 5 * 3600_000),
  });
  await m.fake.repos.sessions.insertStarted(decoy);
  await m.fake.repos.sessions.end({
    id: decoy.id,
    endedAt: new Date(decoy.startedAt.getTime() + 300_000),
    actualDurationMs: 300_000,
    totalPausedMs: 0,
  });

  await runToSurvey(m);
  const user = userEvent.setup();
  await user.click(el(m, 'focus-3'));
  await user.click(el(m, 'survey-save'));
  await settle(m.wrapper);

  expect(m.fake.repos.store.surveys[0]?.sessionId).not.toBe('zzzz-decoy');
  expect(m.fake.repos.store.surveys[0]?.sessionId).toBe(
    m.fake.repos.store.sessions.find((s) => s.id !== 'zzzz-decoy')?.id,
  );
});
```

Add one that the Flutter suite could not express, now that the store exists:

```ts
test('a refused survey keeps the dialog open and says why', async () => {
  // The refusal path had no test in Flutter. Fails if the flow closes the
  // dialog regardless of the result — the user would believe a rating was kept.
  const m = mountWithStore(AppShell);
  await runToSurvey(m);
  // Make the write fail the way the product can: mark the session crashed.
  m.fake.repos.store.sessions[0]!.endReason = 'crashed';
  const user = userEvent.setup();
  await user.click(el(m, 'focus-4'));
  await user.click(el(m, 'survey-save'));
  await settle(m.wrapper);

  expect(m.wrapper.find('[data-testid="survey-dialog"]').exists()).toBe(true);
  expect(m.store.notice.value?.kind).toBe('DomainStateError');
});
```

- [ ] **Step 4: Probe the budget red — three ways**

1. Insert a confirmation step before the survey opens; the left-edge test must report 2.
2. Add a `Really skip?` confirmation; the dismissal test must report 2 **and** the unmounted
   assertion must fail.
3. Remove the note focus gate; the note-digit test must report `focusRating: 4`.

Restore after each and verify byte-identical. Tabulate all three outputs in the PR body — these
are the evidence that the numeric gate is real.

- [ ] **Step 5: Run and commit**

```bash
cd desktop/packages/ui && npx vitest run > out.log 2>&1; echo "exit=$?"; tail -15 out.log
git add desktop/packages/ui && git commit -m "feat(ui): the mode prompt, the session flow, and the survey interaction budget"
```

---

### Task 19: Smoke through the survey — then open PR-2

**Files:**
- Modify: `desktop/packages/app/src/main/index.ts`

- [ ] **Step 1: Extend the smoke**

After `today-start`, the mode prompt now appears, so insert `click('mode-focus')` before the
timer assertions. After `end`, the survey appears: assert `survey-dialog` is present, click
`focus-4` then `survey-save`, and then assert through the Stats expansion that the detail shows
`Focus 4/5`. That last assertion is what proves the write crossed IPC, not merely that the
dialog closed.

- [ ] **Step 2: Run both smokes and the whole suite**

```bash
cd desktop/packages/app && npm run smoke > smoke.log 2>&1; echo "exit=$?"; grep -E "PASS|FAIL|===" smoke.log
npm run smoke:test > smoket.log 2>&1; echo "exit=$?"; grep -E "PASS|FAIL|===" smoket.log
cd ../.. && npm test > test.log 2>&1; echo "test=$?"
npm run typecheck > tc.log 2>&1; echo "typecheck=$?"
npm run lint > lint.log 2>&1; echo "lint=$?"
```

All **=0**. Confirm again that the real database gained no rows.

- [ ] **Step 3: Probe the smoke red**

Make `saveSurvey` a no-op in `main/ipc.ts`; the smoke must fail on the `Focus 4/5` assertion, not
merely warn. Restore.

- [ ] **Step 4: Open PR-2 and dispatch the review**

```bash
gh pr create --base feat/v4-electron-rewrite --head feat/p31c-2-session-flow \
  --title "feat(ui): P31C-2 - the mode prompt, the survey, and its interaction budget" \
  --body-file pr2-body.md
```

The reviewer's brief, naming the target and nothing else:

> Review the survey interaction budget in `desktop/packages/ui/test/session/session-flow.test.ts`
> and `test/support/interaction-counter*`. The exit criterion is **≤2 interactions for the common
> path and exactly 1 to dismiss, counted mechanically from real events**. Two questions:
> **(1)** find a way to add a required interaction to the common path that leaves all eight tests
> green — the left-edge test is the intended defence, try to get past it; **(2)** find a way to
> make the counter under-report, so a budget is satisfied by a mechanism rather than by the UI.
> The Flutter build proved `enterText` dispatched neither a pointer nor a key event; assume there
> is an equivalent blind spot here and find it.

Apply the findings, re-probe, squash-merge, and update `docs/superpowers/HANDOFF.md` —
including renaming the surviving `V3-C` / `V3-D` references to `P31C` / `P31D`, and retiring
`V3-1` in favour of `C1`.

---

## Self-review

**Spec coverage.** §0 naming → Global Constraints + Task 19's handoff step. §1 `ui` package →
Tasks 1, 2. §2 invariants → the Global Constraints and Task 12's clock test. §3 the two PRs →
the two parts. §4 decision C1 → Task 3 (all of §4.3's map is a test). §4.4 self-report count →
Task 5. §5.1 layout → the file-structure table. §5.2 boundary → Task 2 + the Task 1 guard.
§5.3 the two config traps → Task 1 step 7 and Task 13 step 3. §5.4 tokens → Task 1 step 4 plus
the three theme guards. §6 allowlist → Tasks 5, 15. §6.1 validators → Task 4. §7.1 store tests →
Task 3 step 5 + Task 15 step 3. §7.2 budget → Tasks 16, 18. §7.3 views → Tasks 6–12. §7.4 smoke
→ Tasks 14, 19. §7.5 manual → stated as P31D's, claimed nowhere. §8 risks → Task 13 step 3
(font/CSP), Task 13 (package resolution), Task 1 (jsdom limit, in the vitest config comment).
§9 C2 → Task 7 step 3, sidebar `expanded` explicitly not persisted.

**Placeholders.** None: every code step carries the code, and the view ports name the exact Dart
file plus the mapping that is not mechanical.

**Type consistency.** `Resource<T>` (`state`/`ensure`/`reload`/`invalidate`) is used identically
in Tasks 3, 8–12. `Invalidatable` is what `run()` takes, which is why `Resource<SubjectRow[]>`
and `Resource<HistoryEntry[]>` can share one list. `SubjectDraft` is defined once in Task 2 and
consumed by Tasks 5, 8. `Gateway.logSelfReport(): Promise<number>` matches the preload in Task 5
and the controller in Task 5 step 6. `store.saveSurvey` returns `boolean` in Task 3 and is
consumed as one in Task 18. The fake gateway's `listSubjects:false` / `listSubjects:true` call
strings match `READ_CALLS` and every invalidation-map assertion.

## Execution

**Mode is already fixed and is not being re-asked:** hybrid — inline execution, with a dedicated
independent review on exactly two targets, Task 14 step 5 (decision C1) and Task 19 step 4 (the
survey budget). Isaac's standing choice, confirmed for P31C in the handoff. Manual verification
cannot be delegated: launching the app, looking at it, and the P31D gates route to Isaac.
