import { expect, test } from 'vitest';

import { ExitController, type ExitDeps } from '../src/main/exit-friction.js';

import type { ActiveSessionSnapshot } from '@nerdyapp/core';

function snap(mode: string, id = 'sess-1'): ActiveSessionSnapshot {
  return {
    id,
    subjectId: 'subj-1',
    mode,
    startedAtMs: 1_700_000_000_000,
    accumulatedPauseMs: 0,
    pauseStartedAtMs: null,
  };
}

interface Harness {
  ctrl: ExitController;
  logged: { sessionId: string; blocked: boolean }[];
  pushes: number;
  closes: number;
  setSession: (s: ActiveSessionSnapshot | null) => void;
  killRenderer: () => void;
  failWrites: () => void;
}

function harness(initial: ActiveSessionSnapshot | null): Harness {
  let session = initial;
  let alive = true;
  let writesFail = false;
  const logged: { sessionId: string; blocked: boolean }[] = [];
  let pushes = 0;
  let closes = 0;
  const deps: ExitDeps = {
    snapshot: () => session,
    logExitAttempt: (a) => {
      if (writesFail) return Promise.reject(new Error('disk full'));
      logged.push({ sessionId: a.sessionId, blocked: a.blocked });
      return Promise.resolve();
    },
    push: () => {
      pushes += 1;
    },
    rendererAlive: () => alive,
    closeWindow: () => {
      closes += 1;
    },
    now: () => new Date(1_700_000_100_000),
  };
  return {
    ctrl: new ExitController(deps),
    logged,
    get pushes() {
      return pushes;
    },
    get closes() {
      return closes;
    },
    setSession: (s) => {
      session = s;
    },
    killRenderer: () => {
      alive = false;
    },
    failWrites: () => {
      writesFail = true;
    },
  };
}

test('a plain session closes untouched (E3)', () => {
  // Fails if the mode gate is dropped: every Normal session would face the
  // friction dialog, which the Tier-1 scope never asked for.
  const h = harness(snap('plain'));
  expect(h.ctrl.onCloseRequested()).toBe(false);
  expect(h.pushes).toBe(0);
});

test('an idle window (no session) closes untouched', () => {
  const h = harness(null);
  expect(h.ctrl.onCloseRequested()).toBe(false);
});

test('EVERY intercepted close rings the doorbell, not just the first', () => {
  /*
   * THE SAFETY FIX. This test previously asserted the opposite — one push,
   * ever — to prevent a "modal storm" that cannot happen: the renderer's
   * prompt flag is behind a `v-if`, so a second ring re-raises at most one
   * dialog. Ringing once was how the window became a trap: anything that lost
   * the first ring (a reload, a dropped frame, a renderer restart) left main
   * blocking every close forever with nothing on screen to answer it.
   *
   * Fails if the doorbell is ever put back behind a one-shot flag.
   */
  const h = harness(snap('focused'));
  expect(h.ctrl.onCloseRequested()).toBe(true);
  expect(h.ctrl.onCloseRequested()).toBe(true);
  expect(h.ctrl.onCloseRequested()).toBe(true);
  expect(h.pushes).toBe(3);
});

test('FAIL OPEN: a close is never blocked when the renderer cannot answer', () => {
  /*
   * focus-enforcement §2.3. An independent review reproduced the alternative
   * in real Electron: with a crashed renderer, five closes left a blank
   * fullscreen always-on-top window that refused X, Alt+F4 and Quit forever,
   * because `send` into a dead webContents is a silent no-op. Task Manager was
   * the only way out, and the session then returned as `crashed` — unratable,
   * so the user lost the survey for real study time as well.
   *
   * Fails if the liveness check is dropped: a blocked close with no way to
   * answer it is a lock, and this app promises friction.
   */
  const h = harness(snap('focused'));
  expect(h.ctrl.onCloseRequested()).toBe(true);
  h.killRenderer();
  expect(h.ctrl.onCloseRequested(), 'the trap must open').toBe(false);
});

test('a dead renderer releases a pending prompt', () => {
  // The crash arrives while a prompt is up. Fails if the pending state
  // outlives the thing that was supposed to answer it — the next close would
  // be blocked against a prompt nobody can see.
  const h = harness(snap('focused'));
  h.ctrl.onCloseRequested();
  h.ctrl.releaseForDeadRenderer();
  h.killRenderer();
  expect(h.ctrl.onCloseRequested()).toBe(false);
});

test('refusing the exit logs blocked=true and keeps the session', () => {
  const h = harness(snap('focused'));
  h.ctrl.onCloseRequested();
  void h.ctrl.resolveExitAttempt(true);
  expect(h.logged).toEqual([{ sessionId: 'sess-1', blocked: true }]);
  expect(h.closes).toBe(0);
});

test('approving the exit logs blocked=false but does not close yet', async () => {
  // E5: proceed writes blocked=false; the actual close waits for the session to
  // end (survey and all) and completeExit. Fails if approving closes the window
  // out from under the survey.
  const h = harness(snap('focused'));
  h.ctrl.onCloseRequested();
  await h.ctrl.resolveExitAttempt(false);
  expect(h.logged).toEqual([{ sessionId: 'sess-1', blocked: false }]);
  expect(h.closes).toBe(0);
});

test('completeExit closes only after approval AND the session has ended', async () => {
  // The ordering the whole flow turns on. Fails if completeExit closes while a
  // session is still live — the renderer runs endSession (survey included)
  // between approval and completion.
  const h = harness(snap('focused'));
  h.ctrl.onCloseRequested();

  h.ctrl.completeExit();
  expect(h.closes, 'not before approval').toBe(0);

  await h.ctrl.resolveExitAttempt(false);
  h.ctrl.completeExit();
  expect(h.closes, 'not while the session is still live').toBe(0);

  h.setSession(null); // the renderer ended it
  h.ctrl.completeExit();
  expect(h.closes, 'now').toBe(1);
});

test('THE PENDING GATE: a spurious resolve writes nothing', async () => {
  // A compromised renderer could call resolveExitAttempt with no prompt shown,
  // salting the escape log with fabricated exit_attempt rows that would drag a
  // session's focus record around. Fails if resolve does not require a pending
  // prompt.
  const h = harness(snap('focused'));
  await h.ctrl.resolveExitAttempt(true);
  await h.ctrl.resolveExitAttempt(false);
  expect(h.logged).toEqual([]);
});

test('completeExit before approval never closes', () => {
  // Same defensive shape from the other side: a renderer cannot force the
  // window shut by calling completeExit out of order.
  const h = harness(snap('focused'));
  h.ctrl.onCloseRequested();
  h.ctrl.completeExit();
  h.ctrl.completeExit();
  expect(h.closes).toBe(0);
});

test('THE APPROVAL GATE: an ended session alone does not close the window', async () => {
  /*
   * Replaces a test that named this gate and could not fail: it asserted
   * `onCloseRequested() === false` after clearing the session, which resolves
   * on the MODE gate two lines earlier and passes against a controller with
   * the approval gate deleted entirely. A review proved a mutant with
   * `if (!this.exitApproved) return;` removed passed all nine tests.
   *
   * This one isolates the gate: same ended session, the only difference is
   * whether an exit was ever approved.
   */
  const unapproved = harness(snap('focused'));
  unapproved.ctrl.onCloseRequested();
  await unapproved.ctrl.resolveExitAttempt(true); // stayed
  unapproved.setSession(null); // then ended the session normally, later
  unapproved.ctrl.completeExit();
  expect(unapproved.closes, 'no approval, no close').toBe(0);

  const approved = harness(snap('focused'));
  approved.ctrl.onCloseRequested();
  await approved.ctrl.resolveExitAttempt(false); // leaving
  approved.setSession(null);
  approved.ctrl.completeExit();
  expect(approved.closes, 'approved, so it closes').toBe(1);
});

test('a prompt is bound to ITS session: the row never lands on another', async () => {
  // Reproduced by review against the real controller: prompt raised on a
  // focused session, snapshot swapped to a different one, answer → the row
  // was written against the WRONG session. A plain session can never
  // legitimately carry an exit attempt (E3), so this silently corrupted the
  // cross-mode comparison focus-enforcement §7 exists to make.
  const h = harness(snap('focused', 'sess-1'));
  h.ctrl.onCloseRequested();
  h.setSession(snap('plain', 'sess-2'));
  await h.ctrl.resolveExitAttempt(true);
  expect(h.logged).toEqual([]);
});

test('a failed write never blocks the exit', async () => {
  /*
   * The fail-open rule inverted would be: a full disk keeps the user in.
   * Approval is recorded before the write, so a rejected insert costs a row
   * we regret, not a person stuck. Fails if approval is moved back after the
   * await — probed end-to-end by review, where a rejecting write left the
   * window open with no notice at all.
   */
  const h = harness(snap('focused'));
  h.ctrl.onCloseRequested();
  h.failWrites();
  await expect(h.ctrl.resolveExitAttempt(false)).rejects.toThrow('disk full');
  h.setSession(null);
  h.ctrl.completeExit();
  expect(h.closes, 'the exit survives a failed log write').toBe(1);
});

test('an approval is consumed, so it cannot close a later session', async () => {
  // Approve, never complete; a later session comes and goes. Fails if
  // exitApproved is a permanent latch — the window would slam shut the moment
  // some unrelated session ended.
  const h = harness(snap('focused'));
  h.ctrl.onCloseRequested();
  await h.ctrl.resolveExitAttempt(false);
  h.setSession(null);
  h.ctrl.completeExit();
  expect(h.closes).toBe(1);

  h.ctrl.completeExit();
  h.ctrl.completeExit();
  expect(h.closes, 'the approval was spent').toBe(1);
});
