import type {
  ActiveSessionSnapshot,
  HistoryEntry,
  SessionDetailView,
  SubjectRow,
} from '@nerdyapp/core';

/** Everything the subject dialog collects. `null` clears a field. */
export interface SubjectDraft {
  name: string;
  color: string | null;
  source: string;
  sourceName: string | null;
}

/** What the survey dialog produces, once the flow has attached a session id. */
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
 * The preload object satisfies this structurally, so `app` hands it in and
 * nothing adapts. Tests hand in a gateway backed by
 * `createFixtureRepositories()` — the real repository implementation with the
 * real rules — so a component test sees a genuine constraint refusal carrying a
 * genuine `kind`, rather than a stub that agrees with whatever the component
 * expects.
 *
 * This interface is why `ui` imports no Electron: it is V3 spec §5's "the
 * renderer never learns which one it is talking to", written down.
 *
 * Nullable values are `| null`, never optional properties — SQL has NULL, not
 * "absent", and the two are different contracts (the convention `core`'s ports
 * already hold to).
 */
export interface Gateway {
  listSubjects(archived?: boolean): Promise<SubjectRow[]>;
  createSubject(draft: SubjectDraft): Promise<string>;
  updateSubject(id: string, draft: SubjectDraft): Promise<void>;
  setSubjectArchived(id: string, archived: boolean): Promise<void>;
  /** Soft delete — history joins keep the name (data-model.md §2). */
  deleteSubject(id: string): Promise<void>;

  getActiveSession(): Promise<ActiveSessionSnapshot | null>;
  startSession(subjectId: string, mode?: 'plain' | 'focused'): Promise<ActiveSessionSnapshot>;
  togglePause(): Promise<ActiveSessionSnapshot | null>;
  endSession(): Promise<void>;
  /**
   * Records THAT a distraction happened. Takes no argument, deliberately: the
   * log records the kind of event, never which application was involved
   * (data-model.md §3.6). The return is the session's new count — a number is
   * not an identity.
   */
  logSelfReport(): Promise<number>;

  listHistory(): Promise<HistoryEntry[]>;
  loadSessionDetail(sessionId: string): Promise<SessionDetailView>;
  saveSurvey(draft: SurveyDraft): Promise<void>;

  /** Resolves to the chosen path, or null if the user cancelled. */
  backupDatabase(): Promise<string | null>;

  // ── Focused mode (P32A) ────────────────────────────────────────────────
  /** The user's answer to the exit prompt. `stay = true` refuses the exit. */
  resolveExitAttempt(stay: boolean): Promise<void>;
  /** "The survey is done — actually close now." Gated in main on approval. */
  completeExit(): Promise<void>;
  /** Opens Windows' Do Not Disturb settings. The URI lives in main. */
  openDndSettings(): Promise<void>;

  /**
   * The one push surface (decision C1): a doorbell from main carrying `{ kind }`
   * and nothing else. Returns unsubscribe.
   *
   * OPTIONAL, so the fixture executable and every component test that mounts
   * without a real preload keep working — the shell treats its absence as "no
   * pushes will ever arrive", which is true of those builds.
   */
  onSessionEvent?(cb: (e: { kind: string }) => void): () => void;
}
