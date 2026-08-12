import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import FocusBar from '../../src/session/FocusBar.vue';
import { mountWithStore, settle } from '../support/mount.js';

/**
 * `setInterval` and `Date` are faked so the component's repaint tick can be
 * driven deterministically. `setTimeout` stays REAL on purpose: `settle()`
 * drains the microtask/macrotask queue with `setTimeout(0)`, and faking it
 * would deadlock every `await settle(...)` below.
 */
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});

test('the timer is computed from timestamps, and freezes while paused', async () => {
  // THE assertion a tick counter cannot satisfy (architecture.md §3.4). Fails
  // if elapsed is ever accumulated rather than derived: the paused re-read
  // below would keep counting.
  const { wrapper, store, fake } = mountWithStore(FocusBar);
  const id = await fake.repos.subjects.create({ name: 'Physics' });
  await store.startSession(id);
  await settle(wrapper);

  fake.advance(5_000);
  vi.setSystemTime(fake.now());
  await vi.advanceTimersByTimeAsync(600);
  await settle(wrapper);
  expect(wrapper.find('[data-testid="focus-timer"]').text()).toBe('00:00:05');

  await store.togglePause();
  fake.advance(10_000);
  vi.setSystemTime(fake.now());
  await vi.advanceTimersByTimeAsync(600);
  await settle(wrapper);
  expect(wrapper.find('[data-testid="focus-timer"]').text()).toBe('00:00:05');
});

test('the distraction button shows the count it got back', async () => {
  // Fails if the button records nothing — the regression the V3-B smoke proved
  // was invisible to every other check.
  const { wrapper, store, fake } = mountWithStore(FocusBar);
  const id = await fake.repos.subjects.create({ name: 'Physics' });
  await store.startSession(id);
  await settle(wrapper);
  await wrapper.find('[data-testid="self-report"]').trigger('click');
  await settle(wrapper);
  expect(wrapper.find('[data-testid="self-report-count"]').text()).toContain('×1');
  expect(await fake.repos.interruptions.countSelfReports(fake.repos.store.sessions[0]!.id)).toBe(1);
});

test('End is latched for the duration of the await', async () => {
  // Fails if the latch is removed: two activations inside one frame would each
  // run the end path.
  const { wrapper, store, fake } = mountWithStore(FocusBar);
  const id = await fake.repos.subjects.create({ name: 'Physics' });
  await store.startSession(id);
  await settle(wrapper);
  const end = wrapper.find('[data-testid="end"]');
  await end.trigger('click');
  expect((end.element as HTMLButtonElement).disabled).toBe(true);
});

test('a focused session offers the settings link, with honest copy', async () => {
  // R1 proved Windows grants no way to turn Do Not Disturb on, and no way to
  // read whether it is on. So this card claims NOTHING — it says what the app
  // cannot do and points at the place that can. Fails if the copy ever grows a
  // claim, or if the button stops reaching the gateway.
  const { wrapper, store, fake } = mountWithStore(FocusBar);
  const id = await fake.repos.subjects.create({ name: 'Physics' });
  await store.startSession(id, 'focused');
  await settle(wrapper);

  expect(wrapper.text()).toContain("Windows doesn't let apps turn on Do Not Disturb");
  await wrapper.find('[data-testid="open-dnd"]').trigger('click');
  await settle(wrapper);
  expect(fake.calls.filter((c) => c === 'openDndSettings')).toHaveLength(1);
});

test('a PLAIN session offers no settings link at all', async () => {
  // Fails if the mode gate is dropped: a Normal session would advertise a
  // Do-Not-Disturb step nobody asked for, in a mode that never claimed to
  // quiet anything.
  const { wrapper, store, fake } = mountWithStore(FocusBar);
  const id = await fake.repos.subjects.create({ name: 'Physics' });
  await store.startSession(id, 'plain');
  await settle(wrapper);

  expect(wrapper.find('[data-testid="open-dnd"]').exists()).toBe(false);
  expect(wrapper.text()).not.toContain('Do Not Disturb');
});
