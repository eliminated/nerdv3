/**
 * THE ALLOWLIST. Everything the renderer can ask the main process to do.
 *
 * There is deliberately no generic `invoke(name, args)` dispatcher (plan P31B,
 * decision B2): one would let a compromised renderer reach anything registered
 * in the main process, and it would make the privacy surface impossible to
 * review at a glance. Enumerating costs a few lines and puts every capability
 * in one file.
 *
 * Adding a capability means editing this list, which fails `ipc-surface.test.ts`
 * until the test is edited too — so it cannot happen quietly.
 *
 * PRIVACY, stated precisely — an earlier version of this comment overclaimed.
 * What holds is narrower and is the thing that matters: no channel can put app
 * identity into the INTERRUPTION LOG. `logSelfReport` takes no argument, no
 * channel forwards a caller-supplied `kind`, and `detail` is written by nothing.
 * That is the guarantee of data-model.md §3.6, and it crosses the process
 * boundary here for the first time.
 *
 * `createSubject` DOES accept free text — it is a subject name the user types —
 * so it is validated and bounded in core's `rules.ts` rather than trusted.
 *
 * P31C WIDENED THIS FROM TEN TO THIRTEEN, for full subject CRUD, so the
 * Subjects view is a real view rather than a stamped shell. Two of the changes
 * are arguments rather than siblings:
 *
 *  * `listSubjects` gained an `archived` boolean. A boolean cannot carry
 *    identity, and one channel per boolean would bloat the surface this file
 *    exists to keep reviewable at a glance.
 *  * `createSubject` gained the rest of the draft — colour, source, source
 *    name. `sourceName` is free text, a course name the user types; it is
 *    bounded in `rules.ts` and it lands in the subjects table, never the event
 *    log.
 *
 * The guarantee above is therefore unchanged: no channel here can put app
 * identity into the event log.
 *
 * P31C-2 WIDENED IT AGAIN, THIRTEEN TO FOURTEEN, for `saveSurvey`. It carries
 * the second free-text field to cross this boundary — the survey note the user
 * types — and the same reasoning applies: it is bounded in `rules.ts` and it
 * lands in the survey table, which is not the event log. What would breach the
 * line is a channel that lets the renderer NAME an event; this one cannot, and
 * `saveSurvey` refuses any session that did not end normally, at the data
 * layer, so the dialog cannot talk core into a row.
 *
 * P32A WIDENED IT FOURTEEN TO SEVENTEEN, for exit friction. All three are
 * FORWARDERS whose preconditions live in main, out of the renderer's reach:
 * `resolveExitAttempt` carries one boolean and writes nothing unless main
 * itself showed a prompt (so the renderer cannot fabricate escape-log rows);
 * `completeExit` takes nothing and closes nothing unless the exit was approved
 * and the session already ended; `openDndSettings` takes nothing and opens a
 * URI hard-coded in main — a renderer-supplied URL into openExternal would be
 * the P31B navigation exploit with an extra step. Still no channel that lets
 * the renderer name an event kind: `resolveExitAttempt`'s kind is fixed by the
 * handler, and `blocked` is derived from the boolean, not carried.
 *
 * (That last sentence names no table, deliberately. The write-confinement
 * guard scans raw source, so a comment quoting the table name reads to it as a
 * real reach — it fires on false positives by design, because a guard that
 * under-fires on a real leak is the expensive kind of wrong.)
 */
export const CHANNELS = [
  'backupDatabase',
  'completeExit',
  'createSubject',
  'deleteSubject',
  'endSession',
  'getActiveSession',
  'listHistory',
  'listSubjects',
  'loadSessionDetail',
  'logSelfReport',
  'openDndSettings',
  'resolveExitAttempt',
  'saveSurvey',
  'setSubjectArchived',
  'startSession',
  'togglePause',
  'updateSubject',
] as const;

export type Channel = (typeof CHANNELS)[number];

/** Prefixed so a channel can never collide with Electron's own. */
export const channelName = (c: Channel): string => `nerdy:${c}`;

/**
 * THE PUSH SURFACE — main → renderer, subscribe-only (P32A, the C1 door).
 *
 * Enumerated beside CHANNELS and pinned the same three ways, because it is the
 * same kind of thing: capability crossing the process boundary. It stayed
 * empty for two whole plans on purpose — every mutation was renderer-initiated,
 * so a listener surface would have shipped with no producer. Phase 3's
 * focus-loss detection is the first real producer, exactly as decision C1
 * predicted.
 *
 * A push is a DOORBELL, not a data channel: the payload is `{ kind }` from the
 * closed vocabulary and nothing else. The renderer re-reads whatever it needs
 * through the invoke allowlist above. That is what keeps the privacy line
 * unmoved — nothing here can carry a window title, because nothing here can
 * carry anything but one bare token.
 */
export const EVENTS = ['sessionEvent'] as const;

export type PushEvent = (typeof EVENTS)[number];

export const eventName = (e: PushEvent): string => `nerdy:evt:${e}`;

export interface SessionEventPush {
  readonly kind: string;
}

/**
 * Errors cross the boundary as a VALUE, never as a thrown error (decision B6).
 *
 * Electron's IPC uses structured clone, which does not preserve error
 * subclasses — `DomainStateError` and `ValidationError` would both arrive as
 * plain `Error`, and the renderer could not tell "rating out of range" from
 * "that session already ended". The `kind` field carries what the class would
 * have.
 */
export type IpcResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly kind: string; readonly message: string };
