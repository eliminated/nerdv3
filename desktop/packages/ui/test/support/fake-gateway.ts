import {
  ActiveSession,
  createFixtureRepositories,
  newId,
  type FixtureStore,
  type Repositories,
} from '@nerdyapp/core';

import type { Gateway, SubjectDraft, SurveyDraft } from '../../src/data/gateway.js';

/**
 * A `Gateway` backed by the REAL fixture repositories.
 *
 * Not a stub. Every write goes through `core`'s rules, so a component test sees
 * the refusal the product gives, carrying the `kind` the product carries — the
 * fixture and SQLite bindings are held together by one shared contract suite
 * precisely so this is true.
 *
 * It also mirrors `SessionController`'s ownership of live session state, since
 * that class lives in the main process and `ui` never sees it. The orderings it
 * guards are tested there (four mirror pairs, P31B); what is reproduced here is
 * only the shape the renderer observes.
 *
 * Every call is recorded by name so the invalidation-map tests can count
 * RELOADS rather than trusting that a mutation said it invalidated something.
 */
export interface FakeGateway {
  gateway: Gateway;
  calls: string[];
  repos: Repositories & { store: FixtureStore };
  /** Advance the clock the fixtures and sessions see, in milliseconds. */
  advance(ms: number): void;
  now(): Date;
  /** Rings the renderer-side doorbell exactly as a main-process push would. */
  emitSessionEvent(kind: string): void;
}

export function createFakeGateway(startAtMs = 1_700_000_000_000): FakeGateway {
  let clockMs = startAtMs;
  const now = (): Date => new Date(clockMs);
  const repos = createFixtureRepositories(now);
  const calls: string[] = [];
  const listeners = new Set<(e: { kind: string }) => void>();
  let current: ActiveSession | null = null;

  const record = (name: string): void => {
    calls.push(name);
  };

  const gateway: Gateway = {
    listSubjects: async (archived = false) => {
      // Recorded WITH the argument: the active and archived lists are separate
      // resources, and a test must be able to tell which one reloaded.
      record(`listSubjects:${String(archived)}`);
      return repos.subjects.list({ archived });
    },
    createSubject: async (draft: SubjectDraft) => {
      record('createSubject');
      return repos.subjects.create(draft);
    },
    updateSubject: async (id, draft) => {
      record('updateSubject');
      return repos.subjects.update(id, draft);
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
      const session = ActiveSession.start({ id: newId(), subjectId, startedAt: now(), mode });
      // Claimed before the await, as the real controller does: assigning after
      // the insert leaves a window in which a second start sees no session.
      current = session;
      try {
        await repos.sessions.insertStarted(session);
      } catch (error) {
        if (current === session) current = null;
        throw error;
      }
      return session.toSnapshot();
    },
    togglePause: async () => {
      record('togglePause');
      const s = current;
      if (s === null) return null;
      const at = now();
      const next = s.isPaused ? s.resume(at) : s.pause(at);
      await repos.sessions.updatePausedDuration(next.id, next.accumulatedPauseMs);
      current = next;
      if (s.isPaused) {
        // This transition CLOSED a pause, so the event is complete and is
        // logged once, with the pause's own timestamps. One append-only row per
        // completed pause — never insert-then-update (V3 spec §4.4).
        const pauseStartedAt = s.pauseStartedAt;
        if (pauseStartedAt !== null) {
          await repos.interruptions.logPause({
            sessionId: s.id,
            pauseStartedAt,
            resumedAt: at,
          });
        }
      }
      return next.toSnapshot();
    },
    endSession: async () => {
      record('endSession');
      const s = current;
      if (s === null) return;
      const at = now();
      // Cleared BEFORE the first await, never between the two.
      current = null;
      await repos.sessions.end({
        id: s.id,
        endedAt: at,
        actualDurationMs: s.elapsedMs(at),
        totalPausedMs: s.totalPausedMs(at),
      });
      const pauseStartedAt = s.pauseStartedAt;
      if (s.isPaused && pauseStartedAt !== null) {
        await repos.interruptions.logPause({
          sessionId: s.id,
          pauseStartedAt,
          resumedAt: at,
        });
      }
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
    loadSessionDetail: async (sessionId) => {
      record(`loadSessionDetail:${sessionId}`);
      return repos.sessions.loadSessionDetail(sessionId);
    },
    saveSurvey: async (draft: SurveyDraft) => {
      record('saveSurvey');
      return repos.surveys.save(draft);
    },

    backupDatabase: async () => {
      record('backupDatabase');
      // The test build has no database, and a cancelled dialog returns null.
      // Returning a fake path would let a view claim a backup that never
      // happened.
      return null;
    },

    // ── Focused mode (P32A). Recorded so a flow test can assert call ORDER —
    // the survey must resolve before completeExit, and the recording is what
    // makes that ordering observable rather than assumed. ──────────────────
    resolveExitAttempt: async (stay: boolean) => {
      record(`resolveExitAttempt:${String(stay)}`);
    },
    completeExit: async () => {
      record('completeExit');
    },
    openDndSettings: async () => {
      record('openDndSettings');
    },
    onSessionEvent: (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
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
    emitSessionEvent: (kind) => {
      for (const cb of [...listeners]) cb({ kind });
    },
  };
}

/** The read calls whose reappearance means a resource reloaded. */
const READ_CALLS: readonly string[] = [
  'listSubjects:false',
  'listSubjects:true',
  'listHistory',
  'getActiveSession',
];

/**
 * The reloads visible in a recorded call list.
 *
 * This is what makes the invalidation map testable: it is driven off what the
 * gateway was actually ASKED, not off the map itself, so a test comparing the
 * two can fail.
 */
export const reloads = (calls: string[]): string[] =>
  calls.filter((c) => READ_CALLS.includes(c) || c.startsWith('loadSessionDetail:'));
