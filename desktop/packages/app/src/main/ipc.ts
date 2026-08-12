import {
  DomainStateError,
  ValidationError,
  type Repositories,
  type SubjectFields,
  type SurveyFields,
} from '@nerdyapp/core';

import { assertKind } from '@nerdyapp/core/rules';

import { channelName, eventName, type Channel, type IpcResult } from '../shared/ipc.js';
import type { SessionController } from './session-controller.js';

/**
 * `ipcMain.handle`, injected rather than imported.
 *
 * That is what lets `ipc-surface.test.ts` assert the registered set without an
 * Electron runtime — the surface is only reviewable if it is checkable.
 */
export interface IpcRegistrar {
  on: (channel: string, handler: (...args: unknown[]) => Promise<unknown>) => void;
  repositories: Repositories;
  controller: SessionController;
  /**
   * Shows a save dialog and writes a snapshot, returning the chosen path or
   * null if cancelled. Injected because it needs Electron's dialog — and
   * because the TEST build has no database to back up, so it passes null and
   * the channel refuses.
   */
  backup: (() => Promise<string | null>) | null;
  /**
   * Called after every session MUTATION settles — success and failure alike,
   * because reconciliation reads the truth either way (P32A task 2). This is
   * how the focused window-state machine observes the controller without the
   * controller knowing: declarative sync at the boundary, no ordering to get
   * wrong.
   */
  afterSessionMutation?: () => void;
  /**
   * The exit-friction flow (P32A task 4). Injected because it owns the window
   * and the escape log; null in contexts with no window to close (the surface
   * test). The handlers below only forward — every precondition (the pending
   * gate, the approval gate) lives in the ExitController, in main, where the
   * renderer cannot reach around it.
   */
  exit: {
    resolveExitAttempt: (stay: boolean) => Promise<void>;
    completeExit: () => void;
    openDndSettings: () => void;
  } | null;
}

/**
 * Errors become VALUES here (plan P31B, decision B6). `kind` carries what the
 * error class would have, because structured clone does not preserve subclasses
 * and the renderer must still tell a bad rating from an ended session.
 */
async function settle<T>(work: () => Promise<T>): Promise<IpcResult<T>> {
  try {
    return { ok: true, value: await work() };
  } catch (error) {
    const e = error as { name?: unknown; message?: unknown };
    return {
      ok: false,
      kind: typeof e.name === 'string' ? e.name : 'Error',
      message: typeof e.message === 'string' ? e.message : String(error),
    };
  }
}

/**
 * The IPC boundary sees `unknown` and must not trust its shape.
 *
 * This establishes only that an OBJECT arrived; every field is validated
 * downstream by core's `rules.ts`, in both bindings, which is where the
 * vocabulary lives and where it can be reviewed in one place. Splitting the
 * checking across both layers is how two vocabularies start.
 *
 * The cast is safe precisely because nothing here believes it: `create` and
 * `update` run all four normalisers before touching the database, so a field
 * that is not a string, or is 50 MB long, or is a colour like "red", is a
 * `ValidationError` and not a row.
 */
function asSubjectFields(value: unknown): SubjectFields {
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

/**
 * The survey's own boundary check, mirroring `asSubjectFields`.
 *
 * It establishes only that an object arrived and forwards the fields as the
 * repository declares them. Every value is validated downstream in core's
 * `rules.ts` — `focusRating` is asserted 1–5 BEFORE the nullable path (the
 * boundary erases `number`, so a missing field arrives as null and would
 * otherwise reach a raw NOT NULL constraint instead of a typed
 * `ValidationError`), and the note is bounded rather than merely trimmed.
 *
 * The `?? null` on the optional ratings is not cosmetic: `undefined` does not
 * survive structured clone as a property, and the repository's `?? null` would
 * cover it, but writing it here keeps the two layers agreeing about what
 * "absent" means rather than relying on one of them.
 */
function asSurveyFields(value: unknown): SurveyFields {
  if (typeof value !== 'object' || value === null) {
    throw new ValidationError(`a survey draft must be an object, got ${typeof value}`);
  }
  const d = value as Record<string, unknown>;
  return {
    sessionId: String(d['sessionId']),
    focusRating: d['focusRating'] as number,
    comprehensionRating: (d['comprehensionRating'] ?? null) as number | null,
    difficultyRating: (d['difficultyRating'] ?? null) as number | null,
    note: (d['note'] ?? null) as string | null,
  };
}

/**
 * The one way anything reaches the renderer unasked.
 *
 * Takes a bare `kind` and constructs the payload itself — there is no object
 * parameter, so a caller cannot smuggle a second field through however good
 * its reason sounds.
 *
 * AND THE KIND IS VALIDATED, not merely typed. `rules.ts` names the exact
 * accident this prevents: "the realistic accident is not malice, it is Phase
 * 3's window watcher writing `kind: app_switch_${slug(appName)}`". P32B's
 * watcher is the next caller of this function. Without the check, an
 * application name — a document title, a message thread — would cross into
 * renderer memory, which is the one place the privacy line spends effort
 * keeping identity out of. The write path has always asserted this; until now
 * the push path did not, so the comment in `shared/ipc.ts` promising "nothing
 * here can carry anything but one bare token" was not true of the code.
 *
 * It throws rather than dropping: a caller passing an unknown kind has a bug,
 * and a silently swallowed doorbell is how a window becomes unclosable.
 */
export function pushSessionEvent(
  wc: { send: (channel: string, payload: unknown) => void },
  kind: string,
): void {
  assertKind(kind);
  wc.send(eventName('sessionEvent'), { kind });
}

export function registerIpc(reg: IpcRegistrar): void {
  const { repositories: repos, controller } = reg;

  const handlers: Record<Channel, (...args: unknown[]) => Promise<unknown>> = {
    // `=== true` rather than a cast: anything else the renderer could send —
    // undefined, a string, an object — means the ACTIVE list, which is the
    // safe default. A truthy coercion would make `listSubjects('false')` return
    // the archived set.
    listSubjects: (archived) => repos.subjects.list({ archived: archived === true }),
    createSubject: (draft) => repos.subjects.create(asSubjectFields(draft)),
    updateSubject: (id, draft) => repos.subjects.update(String(id), asSubjectFields(draft)),
    setSubjectArchived: (id, archived) =>
      repos.subjects.setArchived(String(id), archived === true),
    // Soft delete — the subject leaves the lists and history keeps its name.
    deleteSubject: (id) => repos.subjects.remove(String(id)),

    getActiveSession: () => Promise.resolve(controller.snapshot()),
    startSession: (subjectId, mode) =>
      controller.start(String(subjectId), mode === 'focused' ? 'focused' : 'plain'),
    togglePause: () => controller.togglePause(),
    endSession: () => controller.end(),
    // Takes no argument at all: the renderer may say THAT the user was
    // distracted, and has no way to say by what.
    logSelfReport: () => controller.logSelfReport(),

    backupDatabase: async () => {
      if (reg.backup === null) {
        throw new DomainStateError('this build has no database to back up');
      }
      return reg.backup();
    },

    listHistory: () => repos.sessions.listHistory(),
    loadSessionDetail: (sessionId) => repos.sessions.loadSessionDetail(String(sessionId)),

    // The survey's ratings and note. `core` refuses any session that did not
    // end normally, and refuses a second row for the same session — both are
    // the data layer's job, inside a transaction, not the dialog's.
    saveSurvey: (draft) => repos.surveys.save(asSurveyFields(draft)),

    // ── Exit friction (P32A). Forwarders only: the gates live in main. ──────
    // `=== true` for the same reason as listSubjects: anything else the
    // renderer sends means "leave", the destructive-shaped answer, so the
    // coercion must not be able to manufacture a refusal.
    resolveExitAttempt: async (stay) => reg.exit?.resolveExitAttempt(stay === true),
    completeExit: () => Promise.resolve(reg.exit?.completeExit()),
    // The URI lives in main, hard-coded. A channel that forwarded a
    // renderer-supplied URL into shell.openExternal would be the P31B
    // navigation exploit with an extra step.
    openDndSettings: () => Promise.resolve(reg.exit?.openDndSettings()),
  };

  // The three mutations that can change what session is live. `Channel`-typed,
  // so renaming a channel breaks this list at compile time instead of silently
  // un-wiring the window.
  const sessionMutations: readonly Channel[] = ['startSession', 'togglePause', 'endSession'];
  for (const channel of sessionMutations) {
    const inner = handlers[channel];
    handlers[channel] = async (...args: unknown[]) => {
      try {
        return await inner(...args);
      } finally {
        reg.afterSessionMutation?.();
      }
    };
  }

  // Driven off `handlers`, NOT off CHANNELS.
  //
  // Iterating CHANNELS made the surface test unfalsifiable: `registered` was
  // then `CHANNELS.map(channelName)` by construction, so deleting a handler
  // left the test green and the channel merely threw "handler is not a
  // function" at runtime. Driving off the object means a missing handler is a
  // missing registration, which the test can actually see.
  //
  // `Record<Channel, …>` still makes an unlisted key a compile error, so the
  // allowlist remains the authority on what MAY exist.
  for (const channel of Object.keys(handlers) as Channel[]) {
    const handler = handlers[channel];
    reg.on(channelName(channel), (...args: unknown[]) => settle(() => handler(...args)));
  }
}
