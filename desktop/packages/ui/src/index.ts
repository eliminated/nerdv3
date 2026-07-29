/**
 * The public surface of `@nerdyapp/ui`.
 *
 * This package imports Vue and `@nerdyapp/core` TYPES. It never imports
 * Electron and never reaches for the preload global — that object is handed in
 * as a `Gateway` (V3 spec §5), which is what lets the same UI run against the
 * SQLite binding, the in-memory fixture binding, and a component test without
 * knowing the difference. `test/theme.test.ts` enforces it.
 *
 * (Written without naming the global on purpose: the boundary guard scans raw
 * source, so a comment quoting it reads to the guard as a real access. That
 * guard fires on false positives by design — comment stripping was tried in
 * V3-A and failed UNSAFELY, hiding a real write behind a string containing a
 * comment marker. A reworded comment is the cheap half of that trade.)
 */

export { default as AppRoot } from './AppRoot.vue';
export { default as MockStamp } from './shell/MockStamp.vue';

export { dateLine, hhmm, hhmmss, interruptionLabel, startedAtLine } from './data/format.js';

export type { Gateway, SubjectDraft, SurveyDraft } from './data/gateway.js';

export {
  createResource,
  describeError,
  type Invalidatable,
  type Resource,
  type ResourceState,
} from './data/resource.js';
export { createStore, provideStore, useStore, type Notice, type Store } from './data/store.js';
