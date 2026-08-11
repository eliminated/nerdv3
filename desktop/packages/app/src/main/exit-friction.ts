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
 *     rings the doorbell once; the renderer shows the Modernist dialog.
 *  2. the user decides → `resolveExitAttempt(stay)`:
 *     stayed → one row with `blocked = true`, nothing else happens;
 *     leaving → one row with `blocked = false`, and the RENDERER then runs the
 *     ordinary end flow — survey included — because an exit is still a session
 *     that deserves its rating.
 *  3. the renderer calls `completeExit` once the session is gone; only then
 *     does the window actually close, and the re-entrant close event passes
 *     straight through because nothing is live any more.
 *
 * THE PENDING GATE is the security posture: `resolveExitAttempt` writes
 * nothing unless a prompt is actually pending, and `completeExit` closes
 * nothing unless the exit was approved AND the session has ended. A
 * compromised renderer can neither salt the escape log with fabricated rows
 * nor force the window shut mid-session. Main decides what happened; the
 * renderer only answers the question it was asked.
 *
 * Friction, not a lock (focus-enforcement §2.1): the prompt is one dialog, the
 * refusal is one click, and nothing here can prevent the user from leaving —
 * it can only make leaving a decision instead of a reflex.
 */
export class ExitController {
  private promptPending = false;
  private exitApproved = false;

  constructor(private readonly deps: ExitDeps) {}

  /** True = block this close (and the prompt is up or going up). */
  onCloseRequested(): boolean {
    const s = this.deps.snapshot();
    const focusedLive = s !== null && s.mode === 'focused';
    if (!focusedLive) return false; // plain sessions and idle windows close untouched (E3)
    if (!this.promptPending) {
      this.promptPending = true;
      this.deps.push();
    }
    return true;
  }

  /** The user's answer. `stay = true` refuses the exit. */
  async resolveExitAttempt(stay: boolean): Promise<void> {
    if (!this.promptPending) return; // the pending gate: no prompt, no row
    const s = this.deps.snapshot();
    this.promptPending = false;
    if (s === null) return; // the session died while the prompt was up; nothing to log against
    await this.deps.logExitAttempt({
      sessionId: s.id,
      blocked: stay,
      occurredAt: this.deps.now(),
    });
    if (!stay) this.exitApproved = true;
  }

  /** The renderer's "the survey is done, actually close now". */
  completeExit(): void {
    if (!this.exitApproved) return;
    if (this.deps.snapshot() !== null) return; // not while anything is live
    this.deps.closeWindow();
  }
}
