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

test('Today asks to start the CHOSEN subject, not the first one', async () => {
  // Fails if the picker's value is ignored and the first subject is always
  // used. The clock advances between creates so `created_at DESC` puts the
  // decoy (Physics, created second) in row zero deterministically — the same
  // tie-break lesson as subjects.test.ts, and the reason the decoy is created
  // SECOND.
  //
  // Today emits rather than starting: the mode is a per-session choice, so the
  // shell asks it first (session-flow.test.ts covers the rest of the path).
  // Fails if a view ever writes a session behind the prompt's back.
  const { wrapper, store, fake } = mountWithStore(TodayView);
  fake.advance(1000);
  const chem = await fake.repos.subjects.create({ name: 'Chemistry' });
  fake.advance(1000);
  await fake.repos.subjects.create({ name: 'Physics' });
  await store.subjects.reload();
  await settle(wrapper);

  await wrapper.find('[data-testid="today-subject"]').setValue(chem);
  await wrapper.find('[data-testid="today-start"]').trigger('click');
  await settle(wrapper);

  const started = wrapper.findComponent(TodayView).emitted('start');
  expect(started).toHaveLength(1);
  expect((started![0]![0] as { id: string }).id).toBe(chem);
  expect(fake.repos.store.sessions).toEqual([]);
});
