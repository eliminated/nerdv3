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
}

function harness(initial: ActiveSessionSnapshot | null): Harness {
  let session = initial;
  const logged: { sessionId: string; blocked: boolean }[] = [];
  let pushes = 0;
  let closes = 0;
  const deps: ExitDeps = {
    snapshot: () => session,
    logExitAttempt: (a) => {
      logged.push({ sessionId: a.sessionId, blocked: a.blocked });
      return Promise.resolve();
    },
    push: () => {
      pushes += 1;
    },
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

test('a focused session blocks the close and rings the doorbell, once', () => {
  // Fails if a second close spams a second prompt: one friction dialog at a
  // time, or the user drowns in modals.
  const h = harness(snap('focused'));
  expect(h.ctrl.onCloseRequested()).toBe(true);
  expect(h.ctrl.onCloseRequested()).toBe(true);
  expect(h.pushes).toBe(1);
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

test('the approved close passes back through onCloseRequested', () => {
  // completeExit closes via the window, which re-enters the close event; once
  // the session has ended and the exit is approved, that pass must be ALLOWED,
  // not re-blocked into a fresh prompt.
  const h = harness(snap('focused'));
  h.ctrl.onCloseRequested();
  void h.ctrl.resolveExitAttempt(false);
  h.setSession(null);
  expect(h.ctrl.onCloseRequested()).toBe(false);
  expect(h.pushes, 'no second prompt on the approved close').toBe(1);
});
