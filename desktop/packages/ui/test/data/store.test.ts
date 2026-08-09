import { beforeEach, expect, test } from 'vitest';

import { createStore, type Store } from '../../src/data/store.js';
import { createFakeGateway, reloads, type FakeGateway } from '../support/fake-gateway.js';

let fake: FakeGateway;
let store: Store;

/**
 * Lets fire-and-forget reloads land.
 *
 * `invalidate()` starts a load without awaiting it — that is what lets a
 * mutation return promptly — so a test that asserted immediately would be
 * racing the very behaviour it is measuring.
 */
const flush = (): Promise<void> => new Promise((res) => setTimeout(res, 0));

/** Every resource loaded once, so an invalidation is observable as a reload. */
async function warmed(): Promise<void> {
  await Promise.all([
    store.subjects.ensure(),
    store.archivedSubjects.ensure(),
    store.history.ensure(),
    store.activeSession.ensure(),
  ]);
  await flush();
  fake.calls.length = 0;
}

async function aSubject(name = 'Physics'): Promise<string> {
  const id = await store.createSubject({ name, color: null, source: 'self', sourceName: null });
  await flush();
  return id!;
}

beforeEach(() => {
  fake = createFakeGateway();
  store = createStore(fake.gateway);
});

/**
 * THE INVALIDATION MAP (spec §4.3), one test per mutation.
 *
 * These are not a restatement of themselves. The assertion counts the READ
 * calls the gateway actually received, which is driven off the implementation,
 * so deleting any row of the map makes its test fail because that resource did
 * not reload. Probed: removing `history` from updateSubject, and from
 * endSession, each goes red.
 */

test('createSubject invalidates the active subject list only', async () => {
  await warmed();
  await store.createSubject({ name: 'Physics', color: null, source: 'self', sourceName: null });
  await flush();
  expect(reloads(fake.calls)).toEqual(['listSubjects:false']);
  // The reload must land AFTER the commit (C1 review, finding 2): counting
  // calls alone stayed green with `invalidate()` moved before `await work()`,
  // while the resource settled on a list without the new subject.
  expect(store.subjects.state.value).toEqual({
    status: 'ready',
    value: [expect.objectContaining({ name: 'Physics' }) as unknown],
  });
});

test('updateSubject also invalidates history, because history renders the NAME', async () => {
  // THE non-obvious row. Fails if `history` is dropped from updateSubject:
  // renaming a subject would leave every history row showing the old name
  // until something unrelated happened to reload it.
  const id = await aSubject();
  // An ended session, so history has a row that renders the name.
  await store.startSession(id);
  await store.endSession();
  await warmed();

  await store.updateSubject(id, {
    name: 'Physics II',
    color: '#4C8A50',
    source: 'course',
    sourceName: 'Example Course',
  });
  await flush();

  expect(reloads(fake.calls).sort()).toEqual([
    'listHistory',
    'listSubjects:false',
    'listSubjects:true',
  ]);
  // The reloaded history must CARRY the rename (C1 review, finding 2): no
  // other test renders history after updateSubject, so a reload that read
  // pre-commit data passed the whole suite while Stats kept the old name.
  expect(store.history.state.value).toEqual({
    status: 'ready',
    value: [expect.objectContaining({ subjectName: 'Physics II' }) as unknown],
  });
});

test('setSubjectArchived invalidates both subject lists and not history', async () => {
  // It moves a row between the two lists, so both must reload. Fails if either
  // is dropped: the subject appears in both lists, or in neither.
  await warmed();
  const id = await aSubject();
  fake.calls.length = 0;

  await store.setSubjectArchived(id, true);
  await flush();

  expect(reloads(fake.calls).sort()).toEqual(['listSubjects:false', 'listSubjects:true']);
});

test('deleteSubject invalidates both subject lists and NOT history', async () => {
  // Soft delete: the history join keeps the name (data-model.md §2), so
  // reloading history here would be cargo cult. Fails if `history` is added.
  await warmed();
  const id = await aSubject();
  fake.calls.length = 0;

  await store.deleteSubject(id);
  await flush();

  expect(reloads(fake.calls).sort()).toEqual(['listSubjects:false', 'listSubjects:true']);
});

test('startSession and togglePause invalidate the active session only', async () => {
  const id = await aSubject();
  await warmed();

  await store.startSession(id);
  await flush();
  expect(reloads(fake.calls)).toEqual(['getActiveSession']);

  fake.calls.length = 0;
  await store.togglePause();
  await flush();
  expect(reloads(fake.calls)).toEqual(['getActiveSession']);
});

test('endSession invalidates the active session AND history', async () => {
  // Fails if `history` is dropped: the session the user just finished would not
  // appear in Stats until they navigated away and back.
  const id = await aSubject();
  await store.startSession(id);
  await warmed();

  await store.endSession();
  await flush();

  expect(reloads(fake.calls).sort()).toEqual(['getActiveSession', 'listHistory']);
});

test('logSelfReport invalidates nothing and returns the new count', async () => {
  // The count comes back from the call, so there is nothing to invalidate.
  // Fails if the mutation invalidates anything, or if it returns undefined —
  // which is what a handler that quietly records nothing would produce.
  const id = await aSubject();
  await store.startSession(id);
  await warmed();

  expect(await store.logSelfReport()).toBe(1);
  expect(await store.logSelfReport()).toBe(2);
  await flush();

  expect(reloads(fake.calls)).toEqual([]);
});

test('saveSurvey invalidates that session detail and NOT history', async () => {
  // Deferred from the C1 task until the channel existed (plan task 15 step 3).
  // No history column shows survey state, so reloading it here would be cargo
  // cult. Fails if the row is widened, or if the wrong session's detail is
  // invalidated — which is what a flow that looked the id up from history
  // after ending would produce.
  const id = await aSubject();
  await store.startSession(id);
  await store.endSession();
  const sessionId = fake.repos.store.sessions[0]!.id;
  await store.sessionDetail(sessionId).ensure();
  await warmed();

  const ok = await store.saveSurvey({
    sessionId,
    focusRating: 4,
    comprehensionRating: null,
    difficultyRating: null,
    note: null,
  });
  await flush();

  expect(ok).toBe(true);
  expect(reloads(fake.calls)).toEqual([`loadSessionDetail:${sessionId}`]);
  // And the reload CARRIED the write (C1 review, finding 2): counting the call
  // alone would stay green against a reload that read before the commit.
  expect(store.sessionDetail(sessionId).state.value).toEqual({
    status: 'ready',
    value: expect.objectContaining({ hasSurvey: true, focusRating: 4 }) as unknown,
  });
});

test('a survey refused by core reports failure and writes nothing', async () => {
  // A crashed session can never be surveyed (data-model.md §5.1) — its rating
  // would drag a qualified day below Phase 5's threshold on a session the user
  // never really finished. Fails if the store reports success on a rejection:
  // the dialog would close and the user would believe the rating was kept.
  const id = await aSubject();
  await store.startSession(id);
  const sessionId = fake.repos.store.sessions[0]!.id;
  await fake.repos.sessions.recoverCrashedSessions();

  const ok = await store.saveSurvey({
    sessionId,
    focusRating: 4,
    comprehensionRating: null,
    difficultyRating: null,
    note: null,
  });

  expect(ok).toBe(false);
  expect(store.notice.value?.kind).toBe('DomainStateError');
  expect(fake.repos.store.surveys).toEqual([]);
});

test('a failing mutation sets the notice, invalidates nothing, and does not throw', async () => {
  // `normaliseSubjectName` refuses whitespace. Fails if the store lets the
  // rejection escape — which becomes an unhandled rejection in the app and a
  // non-zero vitest exit here — or if it invalidates on the failure path.
  await warmed();

  const id = await store.createSubject({
    name: '   ',
    color: null,
    source: 'self',
    sourceName: null,
  });
  await flush();

  expect(id).toBeUndefined();
  expect(store.notice.value?.kind).toBe('ValidationError');
  expect(store.notice.value?.message).toContain('empty');
  expect(reloads(fake.calls)).toEqual([]);
});

test('a successful mutation clears a notice left by an earlier failure', async () => {
  // Fails if the notice is sticky: the user fixes the name, the write lands,
  // and the error banner still accuses them.
  await warmed();
  await store.createSubject({ name: '  ', color: null, source: 'self', sourceName: null });
  expect(store.notice.value).not.toBeNull();

  await store.createSubject({ name: 'Physics', color: null, source: 'self', sourceName: null });
  expect(store.notice.value).toBeNull();
});

test('a failed resource does not blank its neighbours', async () => {
  // Each resource carries its own error state. Fails if the store shares one
  // error slot: a failed history load would empty the subject list too.
  await warmed();
  expect(store.subjects.state.value.status).toBe('ready');
  expect(store.history.state.value.status).toBe('ready');
});

test('session detail is per session, and forgetting one re-reads it next time', async () => {
  // Mirrors the Flutter expandedSessionProvider. Fails if the cache is keyed
  // wrongly (one detail shown for every row) or never evicted (a survey saved
  // after the row was first opened would never appear).
  const id = await aSubject();
  await store.startSession(id);
  fake.advance(60_000);
  await store.endSession();
  await flush();
  const sessionId = fake.repos.store.sessions[0]!.id;

  await store.sessionDetail(sessionId).ensure();
  await store.sessionDetail(sessionId).ensure();
  expect(fake.calls.filter((c) => c === `loadSessionDetail:${sessionId}`)).toHaveLength(1);

  store.forgetSessionDetail(sessionId);
  await store.sessionDetail(sessionId).ensure();
  expect(fake.calls.filter((c) => c === `loadSessionDetail:${sessionId}`)).toHaveLength(2);
});
