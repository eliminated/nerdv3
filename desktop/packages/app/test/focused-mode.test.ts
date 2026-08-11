import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { expect, test } from 'vitest';

import { FocusedModeController, type FocusWindow } from '../src/main/focused-mode.js';

import type { ActiveSessionSnapshot } from '@nerdyapp/core';

/**
 * The window-state machine, tested as a transition table.
 *
 * The file-level failure sentence: these fail if restriction ever depends on
 * anything but the CURRENT snapshot, or if any transition writes anything
 * anywhere. Restriction state is one in-memory boolean, so process death
 * releases everything by construction — that is focus-enforcement.md §2.3's
 * fail-open rule made structural, and the import guard at the bottom is what
 * keeps "in-memory" from quietly becoming "persisted".
 */

function snapshot(mode: string): ActiveSessionSnapshot {
  return {
    id: 'sess-1',
    subjectId: 'subj-1',
    mode,
    startedAtMs: 1_700_000_000_000,
    accumulatedPauseMs: 0,
    pauseStartedAtMs: null,
  };
}

/** Records every call, in order, so "released once" is distinguishable from "released twice". */
function fakeWindow(): { win: FocusWindow; calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    win: {
      setFullScreen: (b) => calls.push(`fullscreen:${String(b)}`),
      setAlwaysOnTop: (b) => calls.push(`topmost:${String(b)}`),
      blockSleep: () => calls.push('blockSleep'),
      unblockSleep: () => calls.push('unblockSleep'),
    },
  };
}

const RESTRICT = ['fullscreen:true', 'topmost:true', 'blockSleep'];
const RELEASE = ['fullscreen:false', 'topmost:false', 'unblockSleep'];

test('a fresh launch with no session restricts nothing', () => {
  // Exit criterion 4's launch half: recovery closes crashed sessions BEFORE
  // the window exists, so the first sync always sees null — and must do
  // nothing. Fails if sync(null) ever touches the window.
  const { win, calls } = fakeWindow();
  const c = new FocusedModeController(win);
  c.sync(null);
  expect(calls).toEqual([]);
});

test('a plain session restricts nothing (E3)', () => {
  // Fails if the mode gate is dropped: every Normal session would go
  // fullscreen and the mode prompt would be a lie in the other direction.
  const { win, calls } = fakeWindow();
  const c = new FocusedModeController(win);
  c.sync(snapshot('plain'));
  expect(calls).toEqual([]);
});

test('a live focused session restricts the window, once', () => {
  const { win, calls } = fakeWindow();
  const c = new FocusedModeController(win);
  c.sync(snapshot('focused'));
  expect(calls).toEqual(RESTRICT);
});

test('re-syncing the same focused session is idempotent', () => {
  // Every pause/resume re-syncs. Fails if sync is not idempotent: each tick
  // would re-enter fullscreen, which on Windows flickers the whole screen.
  const { win, calls } = fakeWindow();
  const c = new FocusedModeController(win);
  c.sync(snapshot('focused'));
  c.sync(snapshot('focused'));
  c.sync(snapshot('focused'));
  expect(calls).toEqual(RESTRICT);
});

test('ending the session releases everything', () => {
  const { win, calls } = fakeWindow();
  const c = new FocusedModeController(win);
  c.sync(snapshot('focused'));
  c.sync(null);
  expect(calls).toEqual([...RESTRICT, ...RELEASE]);
});

test('a plain session after a focused one releases everything', () => {
  // Fails if release only triggers on null: end-focused-then-start-plain in
  // one flow would leave the plain session trapped fullscreen.
  const { win, calls } = fakeWindow();
  const c = new FocusedModeController(win);
  c.sync(snapshot('focused'));
  c.sync(snapshot('plain'));
  expect(calls).toEqual([...RESTRICT, ...RELEASE]);
});

test('dispose releases a standing restriction', () => {
  // The will-quit path. Fails if dispose forgets the window state and only
  // drops references.
  const { win, calls } = fakeWindow();
  const c = new FocusedModeController(win);
  c.sync(snapshot('focused'));
  c.dispose();
  expect(calls).toEqual([...RESTRICT, ...RELEASE]);
});

test('dispose with nothing restricted does nothing', () => {
  // Fails if dispose releases unconditionally: a plain-session quit would
  // unblockSleep a blocker that was never started, and the real
  // powerSaveBlocker.stop throws on an invalid id.
  const { win, calls } = fakeWindow();
  const c = new FocusedModeController(win);
  c.sync(snapshot('plain'));
  c.dispose();
  expect(calls).toEqual([]);
});

test('sync after dispose can restrict again', () => {
  // Not reachable today (dispose runs at will-quit), but the machine must not
  // wedge: state is a boolean, not a one-way door.
  const { win, calls } = fakeWindow();
  const c = new FocusedModeController(win);
  c.sync(snapshot('focused'));
  c.dispose();
  c.sync(snapshot('focused'));
  expect(calls).toEqual([...RESTRICT, ...RELEASE, ...RESTRICT]);
});

test('the module keeps no state outside itself: no fs, no db, no core imports', () => {
  // "In-memory only" is the fail-open invariant, and an import is how it would
  // quietly stop being true — a settings file here, a column there. Fails if
  // focused-mode.ts imports node:fs, anything from core's runtime, or Electron
  // itself (the window comes IN through the interface, which is what keeps the
  // machine testable).
  const source = readFileSync(
    fileURLToPath(new URL('../src/main/focused-mode.ts', import.meta.url)),
    'utf8',
  );
  const imports = [...source.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
  expect(imports.filter((s) => s?.startsWith('node:'))).toEqual([]);
  expect(imports.filter((s) => s === 'electron')).toEqual([]);
  // Type-only imports from core are fine (the snapshot type); runtime ones are not.
  const coreRuntime = [...source.matchAll(/^import\s+(?!type)[^;]*from\s+['"]@nerdyapp\/core/gm)];
  expect(coreRuntime).toEqual([]);
});

test('every session mutation reconciles the window, even when it fails', async () => {
  // The boundary wiring (plan task 2). Fails if afterSessionMutation is not
  // called after startSession/togglePause/endSession settle — including the
  // FAILURE path, where reconciliation must still read the truth — or if a
  // read like listSubjects starts triggering window work.
  const { registerIpc } = await import('../src/main/ipc.js');
  const { createFixtureRepositories } = await import('@nerdyapp/core');
  const { SessionController } = await import('../src/main/session-controller.js');

  const repos = createFixtureRepositories();
  const handlers = new Map<string, (...a: unknown[]) => Promise<unknown>>();
  let syncs = 0;
  registerIpc({
    on: (channel, handler) => void handlers.set(channel, handler),
    repositories: repos,
    controller: new SessionController(repos),
    backup: null,
    exit: null,
    afterSessionMutation: () => {
      syncs += 1;
    },
  });

  const subjectId = await repos.subjects.create({ name: 'P' });
  await handlers.get('nerdy:listSubjects')!();
  expect(syncs, 'a read is not a session mutation').toBe(0);

  await handlers.get('nerdy:startSession')!(subjectId, 'focused');
  expect(syncs).toBe(1);
  await handlers.get('nerdy:togglePause')!();
  expect(syncs).toBe(2);
  await handlers.get('nerdy:endSession')!();
  expect(syncs).toBe(3);

  // The failure path: starting with an unknown subject is refused by core, the
  // settle() wrapper converts it to an error value - and the window must still
  // be reconciled afterwards.
  const result = (await handlers.get('nerdy:startSession')!('no-such-subject', 'focused')) as {
    ok: boolean;
  };
  expect(result.ok).toBe(false);
  expect(syncs, 'reconciliation runs on failure too').toBe(4);
});
