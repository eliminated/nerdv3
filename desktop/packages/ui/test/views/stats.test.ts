import { expect, test } from 'vitest';

import StatsView from '../../src/views/StatsView.vue';
import { mountWithStore, settle } from '../support/mount.js';
import type { Mounted } from '../support/mount.js';

async function withOneEndedSession(m: Mounted): Promise<string> {
  const subjectId = await m.fake.repos.subjects.create({ name: 'Physics' });
  await m.store.startSession(subjectId);
  m.fake.advance(60_000);
  await m.store.togglePause();
  m.fake.advance(30_000);
  await m.store.togglePause();
  await m.store.logSelfReport();
  await m.store.endSession();
  await settle(m.wrapper);
  return subjectId;
}

test('a session appears in history and expands to its real interruptions', async () => {
  // Fails if the row does not expand, or expands against the wrong session id.
  const m = mountWithStore(StatsView);
  await settle(m.wrapper);
  await withOneEndedSession(m);

  expect(m.wrapper.findAll('[data-testid="history-row"]')).toHaveLength(1);
  await m.wrapper.find('[data-testid="history-row"]').trigger('click');
  await settle(m.wrapper);

  const detail = m.wrapper.find('[data-testid="detail"]').text();
  expect(detail).toContain('Paused');
  expect(detail).toContain('Distraction');
});

test('an unsurveyed session says so rather than showing a zero', async () => {
  // A 0 here would later read as a real bad rating, and Phase 5 weights the
  // day by that number. Fails if the hasSurvey branch is dropped.
  const m = mountWithStore(StatsView);
  await settle(m.wrapper);
  await withOneEndedSession(m);
  await m.wrapper.find('[data-testid="history-row"]').trigger('click');
  await settle(m.wrapper);
  const detail = m.wrapper.find('[data-testid="detail"]').text();
  expect(detail).toContain('cannot qualify a streak day');
  expect(detail).not.toMatch(/Focus\s*0/);
});

test('a crashed session is labelled', async () => {
  // Fails if the endReason branch is dropped: a lower-bound duration would be
  // indistinguishable from a real one.
  const m = mountWithStore(StatsView);
  const subjectId = await m.fake.repos.subjects.create({ name: 'Physics' });
  await m.store.startSession(subjectId);
  m.fake.advance(60_000);
  await m.fake.repos.sessions.recoverCrashedSessions();
  await m.store.history.reload();
  await settle(m.wrapper);
  expect(m.wrapper.find('[data-testid="history-row"]').text()).toContain('crashed');
});

test('collapsing a row forgets its detail so the next open re-reads it', async () => {
  // Fails if the cache is never evicted: a survey saved after the row was first
  // opened would never appear.
  const m = mountWithStore(StatsView);
  await settle(m.wrapper);
  await withOneEndedSession(m);
  await m.wrapper.find('[data-testid="history-row"]').trigger('click');
  await settle(m.wrapper);
  m.fake.calls.length = 0;
  await m.wrapper.find('[data-testid="history-row"]').trigger('click');
  await m.wrapper.find('[data-testid="history-row"]').trigger('click');
  await settle(m.wrapper);
  expect(m.fake.calls.filter((c) => c.startsWith('loadSessionDetail:'))).toHaveLength(1);
});
