import type { ActiveSessionSnapshot } from '@nerdyapp/core';

/**
 * Everything the exit flow needs from the outside, handed in so the whole
 * state machine is testable without Electron.
 */
export interface ExitDeps {
  snapshot: () => ActiveSessionSnapshot | null;
  logExitAttempt: (a: { sessionId: string; blocked: boolean; occurredAt: Date }) => Promise<void>;
  /** Rings the renderer's doorbell — pushSessionEvent('exit_attempt') in production. */
  push: () => void;
  /**
   * Can the renderer still answer a prompt? False after a renderer crash or
   * hang — see the fail-open rule in `onCloseRequested`.
   */
  rendererAlive: () => boolean;
  /** Actually closes the window. Only ever called after approval + session end. */
  closeWindow: () => void;
  now: () => Date;
}

/**
 * Exit friction (P32A task 4, spec E5): closing a focused session costs a
 * decision, and both decisions are logged.
 *
 * The flow, in order:
 *  1. the OS close arrives → `onCloseRequested` returns true (block it) and
 *     rings the doorbell; the renderer shows the Modernist dialog.
 *  2. the user decides → `resolveExitAttempt(stay)`:
 *     stayed → one row with `blocked = true`, nothing else happens;
 *     leaving → one row with `blocked = false`, and the RENDERER then runs the
 *     ordinary end flow — survey included — because an exit is still a session
 *     that deserves its rating.
 *  3. the renderer calls `completeExit` once the session is gone; only then
 *     does the window actually close.
 *
 * THE PENDING GATE is the security posture: `resolveExitAttempt` writes
 * nothing unless a prompt is actually pending FOR THE SESSION THAT IS STILL
 * LIVE, and `completeExit` closes nothing unless the exit was approved AND the
 * session has ended. A compromised renderer can neither salt the escape log
 * with fabricated rows nor force the window shut mid-session.
 *
 * ## FRICTION, NOT A LOCK — and how that was nearly lost
 *
 * focus-enforcement.md §2.1 and §2.3 are safety rules, not preferences: there
 * is always an exit, and enforcement fails OPEN. The first version of this
 * class broke both. It blocked every close while a focused session was live
 * but rang the doorbell only on the FIRST one, and the only thing that could
 * ever clear that flag was an answer from a living renderer. An independent
 * review reproduced the consequence in real Electron: after a renderer crash,
 * five closes left a blank, fullscreen, always-on-top, sleep-blocking window
 * that refused X, Alt+F4 and Quit forever. Task Manager was the only way out —
 * and the session then came back as `crashed`, so the user lost the rating for
 * real study time too.
 *
 * Three things keep that fixed, and none of them may be removed casually:
 *  * the doorbell rings on EVERY intercepted close (the renderer's prompt flag
 *    is idempotent, so a second ring re-raises a dialog that was lost);
 *  * a close is never blocked when the renderer cannot answer it;
 *  * a prompt is bound to the session it was raised for, so nothing outlives
 *    the thing it was about.
 */
export class ExitController {
  /** The session a prompt is currently up for, or null when none is. */
  private promptFor: string | null = null;
  private exitApproved = false;

  constructor(private readonly deps: ExitDeps) {}

  /** True = block this close (and the prompt is up or going up). */
  onCloseRequested(): boolean {
    const s = this.deps.snapshot();
    const focusedLive = s !== null && s.mode === 'focused';
    if (!focusedLive) {
      // Plain sessions and idle windows close untouched (E3). Any stale prompt
      // belonged to a session that is gone.
      this.promptFor = null;
      return false;
    }
    /*
     * FAIL OPEN. A blocked close is only friction if something can still ask
     * the user about it; with a dead or hung renderer it is a trap, and §2.3
     * says enforcement releases rather than traps.
     */
    if (!this.deps.rendererAlive()) {
      this.promptFor = null;
      return false;
    }
    // Ring on EVERY close, not only the first. The renderer's prompt flag is
    // idempotent, so re-ringing costs one no-op; NOT re-ringing costs the user
    // their window if the first ring was ever lost (a reload, a dropped frame).
    this.promptFor = s.id;
    this.deps.push();
    return true;
  }

  /** The user's answer. `stay = true` refuses the exit. */
  async resolveExitAttempt(stay: boolean): Promise<void> {
    const pendingFor = this.promptFor;
    if (pendingFor === null) return; // the pending gate: no prompt, no row
    this.promptFor = null;

    const s = this.deps.snapshot();
    // Bound to ITS session: without this the row lands on whatever happens to
    // be live when the answer arrives, which a compromised renderer can choose
    // — and a plain session can never legitimately carry an exit attempt (E3).
    if (s === null || s.id !== pendingFor) return;

    /*
     * Approval is recorded BEFORE the write, and the write cannot block the
     * exit. Gating the user's ability to leave on a database insert succeeding
     * is the fail-open rule inverted: a full disk would have kept them in.
     * A lost row is a record we regret; a lost exit is a person stuck.
     */
    if (!stay) this.exitApproved = true;
    await this.deps.logExitAttempt({
      sessionId: s.id,
      blocked: stay,
      occurredAt: this.deps.now(),
    });
  }

  /** The renderer's "the survey is done, actually close now". */
  completeExit(): void {
    if (!this.exitApproved) return;
    if (this.deps.snapshot() !== null) return; // not while anything is live
    // Consumed, so a stale approval cannot close a window the user reopened
    // into a later session.
    this.exitApproved = false;
    this.deps.closeWindow();
  }

  /**
   * The renderer died or hung. Everything it was going to answer is now
   * unanswerable, so nothing may stay blocked on it.
   */
  releaseForDeadRenderer(): void {
    this.promptFor = null;
  }
}
