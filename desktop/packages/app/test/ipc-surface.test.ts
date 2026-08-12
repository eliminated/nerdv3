import { expect, test } from 'vitest';

import { createFixtureRepositories } from '@nerdyapp/core';

import { pushSessionEvent, registerIpc } from '../src/main/ipc.js';
import { createApi } from '../src/preload/api.js';
import { CHANNELS, channelName, EVENTS, eventName } from '../src/shared/ipc.js';
import { SessionController } from '../src/main/session-controller.js';

/**
 * The reviewable surface, pinned three ways.
 *
 * A capability can only reach the renderer if it appears in ALL THREE places —
 * the allowlist, a main-process handler, and the preload object. Asserting they
 * are the same set is what makes an accidental widening impossible: registering
 * a handler without exposing it leaves a reachable-but-undeclared channel, and
 * exposing without registering leaves a method that fails at runtime.
 */

test('the allowlist is exactly the operations this build supports', () => {
  // Hand-written, sorted. A fifteenth capability fails here until someone
  // deliberately edits this list — in front of a reviewer.
  expect([...CHANNELS]).toEqual([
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
  ]);
});

test('the subject channels cannot reach the interruption log', () => {
  // P31C widened this surface for full subject CRUD, and three of the new
  // channels carry FREE TEXT — a course name the user types. That is fine, and
  // it is worth stating why: the privacy line is about the `interruptions`
  // table, and a subject draft reaches `subjects`. It is bounded in core's
  // rules.ts rather than trusted, for the same reason the subject name is.
  //
  // Fails if a channel named for an event kind is ever added.
  expect(CHANNELS).not.toContain('logSessionEvent');
  expect(CHANNELS).not.toContain('logInterruption');
  expect(CHANNELS.filter((c) => c.toLowerCase().includes('kind'))).toEqual([]);
  expect(CHANNELS.filter((c) => c.toLowerCase().includes('detail'))).toEqual([
    // The read projection for the Stats expansion — it returns rows, and takes
    // only a session id.
    'loadSessionDetail',
  ]);
});

test('main registers a handler for exactly the allowlisted channels', () => {
  const registered: string[] = [];
  const repos = createFixtureRepositories();
  registerIpc({
    on: (channel) => {
      registered.push(channel);
    },
    repositories: repos,
    controller: new SessionController(repos),
    backup: null,
    exit: null,
  });
  expect(registered.sort()).toEqual(CHANNELS.map(channelName).sort());
});

test('the preload object exposes exactly the allowlisted operations', () => {
  // Invoke methods, one per channel, PLUS one subscription per push event —
  // 'onSessionEvent' is hand-written here the same way the channel list is:
  // a new surface entry of either kind fails this until someone edits it in
  // front of a reviewer.
  const api = createApi(
    () => Promise.resolve({ ok: true, value: null }),
    () => () => undefined,
  );
  expect(Object.keys(api).sort()).toEqual([...CHANNELS, 'onSessionEvent'].sort());
});

test('the push surface is exactly one event, and its payload is exactly one key', () => {
  // The C1 door, opened as a DOORBELL and pinned like the allowlist. The
  // first assertion fails when a second event is added without editing this
  // test. The second fails if the sender's payload ever grows a field — the
  // helper takes a string and builds { kind } itself, so there is no object
  // parameter to smuggle a window title through; this test is what keeps the
  // signature that shape.
  expect([...EVENTS]).toEqual(['sessionEvent']);

  const sent: { channel: string; payload: Record<string, unknown> }[] = [];
  pushSessionEvent(
    { send: (channel, payload) => sent.push({ channel, payload: payload as Record<string, unknown> }) },
    'exit_attempt',
  );
  expect(sent).toHaveLength(1);
  expect(sent[0]?.channel).toBe(eventName('sessionEvent'));
  expect(Object.keys(sent[0]?.payload ?? {})).toEqual(['kind']);
  expect(sent[0]?.payload['kind']).toBe('exit_attempt');
});

test('the push refuses a kind outside the closed vocabulary', () => {
  /*
   * Arity was pinned; the VALUE was not — so a string carrying an application
   * name passed straight through to the renderer, byte-identical, while
   * `Object.keys(payload) === ['kind']` stayed satisfied.
   *
   * `rules.ts` names this exact accident as the reason `KINDS` is a closed
   * set: "the realistic accident is not malice, it is Phase 3's window watcher
   * writing kind: app_switch_${slug(appName)}". That watcher is P32B, the next
   * caller of this function. Fails if the assertion is dropped, which would
   * make `shared/ipc.ts`'s promise that nothing here can carry a window title
   * false again.
   */
  const sent: unknown[] = [];
  const wc = { send: (_c: string, p: unknown) => sent.push(p) };

  expect(() => pushSessionEvent(wc, 'app_switch_Discord — #dm with Alex')).toThrow();
  expect(() => pushSessionEvent(wc, 'app_switch_chrome')).toThrow();
  expect(sent, 'nothing reaches the renderer').toEqual([]);

  // Every documented kind still passes — the check is a vocabulary, not a ban.
  for (const kind of ['app_switch', 'exit_attempt', 'idle_timeout', 'device_locked']) {
    expect(() => pushSessionEvent(wc, kind)).not.toThrow();
  }
  expect(sent).toHaveLength(4);
});

test('no channel name accepts a free-text field that could carry app identity', async () => {
  // The privacy line crosses the process boundary here for the first time
  // (data-model.md §3.6). The renderer may say THAT the user was distracted;
  // it has no way to say by what — `logSelfReport` takes no argument at all,
  // and no channel forwards a caller-supplied `kind`.
  // Behavioural, not `Function.length`: a rest-parameter refactor
  // (`(...args) => call('logSelfReport', ...args)`) has length 0 and would have
  // left the previous version of this test green while forwarding anything.
  const seen: unknown[][] = [];
  const api = createApi(
    (channel, ...args) => {
      seen.push([channel, ...args]);
      return Promise.resolve({ ok: true, value: null });
    },
    () => () => undefined,
  );
  // Cast the FUNCTION, not the argument: the signature already takes none, and
  // the point is to prove that even a caller who forces one through cannot get
  // it forwarded.
  // Returns the new count since P31C — a number, not an identity — so the type
  // moved. What is asserted is unchanged: nothing rides along on the way OUT.
  const forced: (...a: unknown[]) => Promise<number> = api.logSelfReport;
  await forced('app_switch_chrome');
  expect(seen[0], 'nothing may ride along with a self report').toEqual(['nerdy:logSelfReport']);
  expect(CHANNELS).not.toContain('logSessionEvent');
  expect(CHANNELS).not.toContain('logAppSwitch');
});

test('a rejected operation surfaces its kind, not a collapsed Error', () => {
  // Structured clone does not preserve error subclasses, so the renderer must
  // still be able to tell a validation failure from a state failure.
  const api = createApi(
    () => Promise.resolve({ ok: false, kind: 'ValidationError', message: 'rating must be 1..5' }),
    () => () => undefined,
  );
  return expect(api.listSubjects()).rejects.toMatchObject({
    kind: 'ValidationError',
    message: 'rating must be 1..5',
  });
});
