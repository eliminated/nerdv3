import { inject, provide, ref, type InjectionKey, type Ref } from 'vue';

import type {
  ActiveSessionSnapshot,
  HistoryEntry,
  SessionDetailView,
  SubjectRow,
} from '@nerdyapp/core';

import type { Gateway, SubjectDraft, SurveyDraft } from './gateway.js';
import { createResource, describeError, type Invalidatable, type Resource } from './resource.js';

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
  /** True when the row was written; false when it was refused. */
  saveSurvey(draft: SurveyDraft): Promise<boolean>;

  backupDatabase(): Promise<string | null | undefined>;

  // ── Focused mode (P32A). Invalidate nothing: the exit rows land in a
  // session detail nobody has open while the prompt is up, and P32B's push
  // freshness is the doorbell's job, not these mutations'. ─────────────────
  resolveExitAttempt(stay: boolean): Promise<void>;
  completeExit(): Promise<void>;
  openDndSettings(): Promise<void>;
  /** Subscribe to main's doorbell. A gateway without pushes never rings. */
  onSessionEvent(cb: (e: { kind: string }) => void): () => void;
}

/**
 * DECISION C1 (spec §4). The renderer's read state as named resources, with
 * every mutation declaring exactly what it invalidates.
 *
 * WHY THERE IS NO MAIN → RENDERER PUSH CHANNEL: every mutation today is
 * renderer-initiated. Crash recovery runs before the window exists, and nothing
 * else in the main process writes. A listener surface would therefore ship with
 * no producer, and it would widen the preload from invoke-only to bidirectional
 * a phase early — in the file whose entire purpose is being reviewable at a
 * glance.
 *
 * The real producer is Phase 3's focus-loss detection, which writes `app_switch`
 * interruptions from the main process. When it lands, push is ONE call site
 * into the same `invalidate`. That is what makes this not a one-way door, and
 * it is the only reason the decision was worth deferring at all.
 */
export function createStore(gateway: Gateway): Store {
  const subjects = createResource<SubjectRow[]>(() => gateway.listSubjects(false));
  const archivedSubjects = createResource<SubjectRow[]>(() => gateway.listSubjects(true));
  const history = createResource<HistoryEntry[]>(() => gateway.listHistory());
  const activeSession = createResource<ActiveSessionSnapshot | null>(() =>
    gateway.getActiveSession(),
  );

  // Only rows the user has actually expanded, evicted on collapse — mirroring
  // the Flutter expandedSessionProvider. An unbounded cache would hold every
  // survey and note the user ever glanced at for the life of the window, which
  // is a privacy posture as much as a memory one.
  const details = new Map<string, Resource<SessionDetailView>>();
  const sessionDetail = (sessionId: string): Resource<SessionDetailView> => {
    const existing = details.get(sessionId);
    if (existing !== undefined) return existing;
    const created = createResource<SessionDetailView>(() => gateway.loadSessionDetail(sessionId));
    details.set(sessionId, created);
    return created;
  };

  const notice = ref<Notice | null>(null);

  /**
   * Runs a mutation, then invalidates exactly what it touched.
   *
   * A rejection becomes a `notice`, never an escaping promise. The Flutter flow
   * learned this the expensive way — an unhandled repository error silently
   * cost the user a rating — and vitest turns an unhandled rejection into a
   * non-zero exit while reporting every test as passed.
   *
   * Nothing is invalidated on the failure path: a refused write changed no
   * data, and reloading would only hide the refusal behind a flicker.
   */
  async function run<T>(
    work: () => Promise<T>,
    invalidates: readonly Invalidatable[],
  ): Promise<T | undefined> {
    notice.value = null;
    try {
      const value = await work();
      for (const resource of invalidates) resource.invalidate();
      return value;
    } catch (error) {
      notice.value = describeError(error);
      return undefined;
    }
  }

  /**
   * `run` for a mutation that resolves to nothing, reporting whether it wrote.
   *
   * A `void` gateway call resolves to `undefined` on SUCCESS, so
   * `(await run(...)) !== undefined` — which is what this file did until the
   * survey channel existed to exercise it — reported every successful void
   * write as a refusal. Nothing noticed while `saveSurvey` was the only caller
   * and there was no handler behind it: the defect shipped in the plan's own
   * code and survived a review of this file, because no test could reach it.
   *
   * The flag is set only after `work()` resolves, so it cannot be true for a
   * write that threw.
   */
  async function runOk(
    work: () => Promise<void>,
    invalidates: readonly Invalidatable[],
  ): Promise<boolean> {
    let wrote = false;
    await run(async () => {
      await work();
      wrote = true;
    }, invalidates);
    return wrote;
  }

  return {
    subjects,
    archivedSubjects,
    history,
    activeSession,
    sessionDetail,
    forgetSessionDetail: (sessionId) => {
      details.delete(sessionId);
    },

    notice,
    dismissNotice: () => {
      notice.value = null;
    },

    // ── THE INVALIDATION MAP (spec §4.3) ──────────────────────────────────
    // Each row is tested by counting the gateway reads the mutation provokes.

    createSubject: (draft) => run(() => gateway.createSubject(draft), [subjects]),

    // `history` renders the subject NAME, so a rename has to reach it.
    updateSubject: async (id, draft) => {
      await run(() => gateway.updateSubject(id, draft), [subjects, archivedSubjects, history]);
    },

    // Moves a row between the two lists.
    setSubjectArchived: async (id, archived) => {
      await run(() => gateway.setSubjectArchived(id, archived), [subjects, archivedSubjects]);
    },

    // Soft delete: the history join keeps the name, so history is untouched.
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
    // be cargo cult. Returns a boolean because a `void` mutation cannot tell
    // "wrote" from "refused" — and the flow must not close the dialog on a
    // refusal, or the user believes a rating was kept that was not.
    saveSurvey: (draft) =>
      runOk(() => gateway.saveSurvey(draft), [sessionDetail(draft.sessionId)]),

    backupDatabase: () => run(() => gateway.backupDatabase(), []),

    resolveExitAttempt: async (stay) => {
      await run(() => gateway.resolveExitAttempt(stay), []);
    },
    completeExit: async () => {
      await run(() => gateway.completeExit(), []);
    },
    openDndSettings: async () => {
      await run(() => gateway.openDndSettings(), []);
    },
    onSessionEvent: (cb) => gateway.onSessionEvent?.(cb) ?? (() => undefined),
  };
}

const STORE: InjectionKey<Store> = Symbol('nerdy-store');

export const provideStore = (store: Store): void => {
  provide(STORE, store);
};

export function useStore(): Store {
  const store = inject(STORE);
  if (store === undefined) {
    // Loud rather than undefined-dereferencing: a component mounted outside
    // AppRoot would otherwise fail somewhere far from the cause.
    throw new Error('useStore() called outside provideStore() — mount under AppRoot');
  }
  return store;
}
