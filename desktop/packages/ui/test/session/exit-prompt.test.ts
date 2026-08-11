import userEvent from '@testing-library/user-event';
import { mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import type { ActiveSessionSnapshot } from '@nerdyapp/core';

import ExitPrompt from '../../src/session/ExitPrompt.vue';

/**
 * The prompt on its own. It owns no store: it emits and the shell acts, which
 * is what keeps "one answer, one write" true.
 */

const T0 = 1_700_000_000_000;

function snapshot(overrides: Partial<ActiveSessionSnapshot> = {}): ActiveSessionSnapshot {
  return {
    id: 'sess-1',
    subjectId: 'subj-1',
    mode: 'focused',
    startedAtMs: T0,
    accumulatedPauseMs: 0,
    pauseStartedAtMs: null,
    ...overrides,
  };
}

/**
 * Wrappers are UNMOUNTED rather than wiped with `innerHTML = ''`.
 *
 * ModalFrame focuses its panel on mount; clearing the body deletes the focused
 * node without restoring focus, leaving `document.activeElement` null — and
 * user-event refuses to type at nothing.
 */
const mounted: VueWrapper[] = [];
function open(s = snapshot()): VueWrapper {
  const wrapper = mount(ExitPrompt, { props: { snapshot: s }, attachTo: document.body });
  mounted.push(wrapper);
  return wrapper;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  vi.setSystemTime(T0);
});
afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount();
  vi.useRealTimers();
});

test('it shows elapsed time, not a countdown', () => {
  // Decision E2. Schema v1 has no planned duration, so a "time remaining" would
  // be invented. Fails if the copy ever claims a number the app cannot know.
  vi.setSystemTime(T0 + 42 * 60_000 + 7_000);
  const wrapper = open();
  expect(wrapper.text()).toContain('00:42:07');
  expect(wrapper.text().toLowerCase()).not.toContain('remaining');
});

test('the elapsed time is DERIVED, not a number handed in once', async () => {
  /*
   * The defect this replaces: the shell computed elapsed in a `computed` whose
   * only reactive dependency was the session resource, so `new Date()` never
   * re-evaluated. The first prompt was right; the second close attempt — the
   * very case friction exists for — showed the elapsed of the FIRST.
   *
   * Fails against a prompt that caches its number, and against one whose clock
   * does not tick while it sits open.
   */
  const wrapper = open();
  expect(wrapper.text()).toContain('00:00:00');

  vi.setSystemTime(T0 + 90_000);
  await vi.advanceTimersByTimeAsync(600);
  expect(wrapper.text()).toContain('00:01:30');
});

test('the clock excludes paused time, like every other elapsed in the app', async () => {
  // architecture.md §3.4: elapsed is always derived from the session's own
  // timestamps. Fails if the prompt ever does its own wall-clock arithmetic.
  const wrapper = open(snapshot({ accumulatedPauseMs: 60_000 }));
  vi.setSystemTime(T0 + 150_000);
  await vi.advanceTimersByTimeAsync(600);
  expect(wrapper.text()).toContain('00:01:30');
});

test('Keep studying is the primary action, and emits stay when clicked', async () => {
  /*
   * It used to assert the CSS class and never click. Mutation-proved by review:
   * pointing the stay button at `emit('leave')` — the highest-cost mistake this
   * component can make, ending a session the user asked to keep and writing the
   * opposite `blocked` — left every test in this file green.
   */
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const wrapper = open();
  const stay = wrapper.find('[data-testid="exit-stay"]');
  expect(stay.classes()).toContain('na-btn--primary');
  expect(wrapper.find('[data-testid="exit-leave"]').classes()).not.toContain('na-btn--primary');

  await user.click(stay.element);
  expect(wrapper.emitted('stay')).toHaveLength(1);
  expect(wrapper.emitted('leave')).toBeUndefined();
});

test('Escape keeps the session running', async () => {
  // The cheapest key does the least destructive thing. Fails if Escape ever
  // maps to leave, or if the frame stops answering it at all.
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const wrapper = open();
  await user.keyboard('{Escape}');
  expect(wrapper.emitted('stay')).toHaveLength(1);
  expect(wrapper.emitted('leave')).toBeUndefined();
});

test('End session and leave emits leave, and nothing else', async () => {
  // Fails if the outcomes are ever crossed — which would log the opposite
  // `blocked` value and quietly invert the escape record.
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const wrapper = open();
  await user.click(wrapper.find('[data-testid="exit-leave"]').element);
  expect(wrapper.emitted('leave')).toHaveLength(1);
  expect(wrapper.emitted('stay')).toBeUndefined();
});
