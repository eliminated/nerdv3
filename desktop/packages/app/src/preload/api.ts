import type {
  ActiveSessionSnapshot,
  HistoryEntry,
  SessionDetailView,
  SubjectFields,
  SubjectRow,
  SurveyFields,
} from '@nerdyapp/core';

import { channelName, type Channel, type IpcResult } from '../shared/ipc.js';

export type Invoke = (channel: string, ...args: unknown[]) => Promise<IpcResult<unknown>>;

/**
 * An error carrying the `kind` the class would have had, since structured clone
 * collapses subclasses (decision B6). The renderer catches this and can still
 * distinguish `ValidationError` from `DomainStateError`.
 */
export class IpcError extends Error {
  constructor(
    override readonly message: string,
    readonly kind: string,
  ) {
    super(message);
    this.name = 'IpcError';
  }
}

/**
 * The preload surface, built as a plain object so it is testable without an
 * Electron runtime — `ipc-surface.test.ts` asserts its keys are exactly the
 * allowlist. Enumerated by hand: no generic dispatcher (decision B2).
 */
export function createApi(invoke: Invoke) {
  const call = async <T>(channel: Channel, ...args: unknown[]): Promise<T> => {
    const r = (await invoke(channelName(channel), ...args)) as IpcResult<T>;
    if (!r.ok) throw new IpcError(r.message, r.kind);
    return r.value;
  };

  return {
    /** Opens a save dialog; resolves to the chosen path, or null if cancelled. */
    backupDatabase: (): Promise<string | null> => call('backupDatabase'),

    listSubjects: (archived = false): Promise<SubjectRow[]> => call('listSubjects', archived),
    createSubject: (draft: SubjectFields): Promise<string> => call('createSubject', draft),
    updateSubject: (id: string, draft: SubjectFields): Promise<void> =>
      call('updateSubject', id, draft),
    setSubjectArchived: (id: string, archived: boolean): Promise<void> =>
      call('setSubjectArchived', id, archived),
    /** Soft delete: history keeps the name (data-model.md §2). */
    deleteSubject: (id: string): Promise<void> => call('deleteSubject', id),

    getActiveSession: (): Promise<ActiveSessionSnapshot | null> => call('getActiveSession'),
    startSession: (subjectId: string, mode?: 'plain' | 'focused'): Promise<ActiveSessionSnapshot> =>
      call('startSession', subjectId, mode ?? 'plain'),
    togglePause: (): Promise<ActiveSessionSnapshot | null> => call('togglePause'),
    endSession: (): Promise<void> => call('endSession'),
    /**
     * No argument, deliberately: THAT a distraction happened, never by what.
     * Returns the session's new count — a number is not an identity.
     */
    logSelfReport: (): Promise<number> => call('logSelfReport'),

    listHistory: (): Promise<HistoryEntry[]> => call('listHistory'),
    loadSessionDetail: (sessionId: string): Promise<SessionDetailView> =>
      call('loadSessionDetail', sessionId),
    /**
     * The ratings and the note. Carries free text, and says so — but it names a
     * SESSION, never an event kind, so the privacy line is untouched.
     */
    saveSurvey: (draft: SurveyFields): Promise<void> => call('saveSurvey', draft),
  };
}

export type NerdyApi = ReturnType<typeof createApi>;
