import { expect, test } from 'vitest';

import TodayView from '../../src/views/TodayView.vue';
import { mountWithStore, settle } from '../support/mount.js';

test('with no subjects, Today tells the user where to create one', async () => {
  // Fails if the empty branch is dropped — the card would render a Start button
  // with nothing to start.
  const { wrapper } = mountWithStore(TodayView);
  await settle(wrapper);
  expect(wrapper.text()).toContain('Create a subject first');
  expect(wrapper.find('[data-testid="today-start"]').exists()).toBe(false);
});

test('Today starts a session for the chosen subject', async () => {
  // Fails if the picker's value is ignored and the first subject is always
  // used. The clock advances between creates so `created_at DESC` puts the
  // decoy (Physics, created second) in row zero deterministically — the same
  // tie-break lesson as subjects.test.ts.
  const { wrapper, store, fake } = mountWithStore(TodayView);
  fake.advance(1000);
  const chem = await fake.repos.subjects.create({ name: 'Chemistry' });
  fake.advance(1000);
  await fake.repos.subjects.create({ name: 'Physics' });
  await store.subjects.reload();
  // Warmed so the post-start assertion can observe the reload — an idle
  // resource ignores invalidation by design (resource.test.ts).
  await store.activeSession.ensure();
  await settle(wrapper);

  await wrapper.find('[data-testid="today-subject"]').setValue(chem);
  await wrapper.find('[data-testid="today-start"]').trigger('click');
  await settle(wrapper);

  expect(fake.repos.store.sessions[0]?.subjectId).toBe(chem);
  const snapshot = store.activeSession.state.value;
  expect(snapshot).toEqual({ status: 'ready', value: expect.anything() as unknown });
});
