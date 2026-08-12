import userEvent from '@testing-library/user-event';
import { mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import type { ActiveSessionSnapshot } from '@nerdyapp/core';

import ReturnPrompt from '../../src/session/ReturnPrompt.vue';

/**
 * The return prompt on its own.
 *
 * It reports a row main has already written, so it owns no store and has
 * nothing to decide. Everything here is about that being TRUE: one control, one
 * interaction, and an honest number.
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
 * Wrappers are UNMOUNTED rather than wiped with `innerHTML = ''` — ModalFrame
 * focuses its panel on mount, and clearing the body deletes the focused node
 * without restoring focus, leaving user-event with nothing to type at.
 */
const mounted: VueWrapper[] = [];
function open(s = snapshot()): VueWrapper {
  const wrapper = mount(ReturnPrompt, { props: { snapshot: s }, attachTo: document.body });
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

test('it shows elapsed time, never a countdown', () => {
  // Decision E2. Schema v1 has no planned duration, so "time remaining" would
  // be invented. Fails if the copy ever claims a number the app cannot know.
  vi.setSystemTime(T0 + 42 * 60_000 + 7_000);
  const wrapper = open();
  expect(wrapper.text()).toContain('00:42:07');
  expect(wrapper.text().toLowerCase()).not.toContain('remaining');
  expect(wrapper.text().toLowerCase()).not.toContain('left');
});

test('the elapsed figure is DERIVED, and keeps ticking while the prompt sits open', async () => {
  // The defect P32A's review found in the exit prompt: the shell computed
  // elapsed in a `computed` whose only reactive dependency was the session
  // resource, so `new Date()` never re-evaluated and the second prompt showed
  // the first one's number. Fails against a prompt that caches its figure, and
  // against one whose clock does not tick.
  const wrapper = open();
  expect(wrapper.text()).toContain('00:00:00');

  vi.setSystemTime(T0 + 90_000);
  await vi.advanceTimersByTimeAsync(600);
  expect(wrapper.text()).toContain('00:01:30');
});

test('the clock excludes paused time, like every other elapsed in the app', async () => {
  // architecture.md §3.4: elapsed is always derived from the session's own
  // timestamps, through ActiveSession's arithmetic. Fails if the prompt does
  // its own wall-clock subtraction.
  const wrapper = open(snapshot({ accumulatedPauseMs: 60_000 }));
  vi.setSystemTime(T0 + 150_000);
  await vi.advanceTimersByTimeAsync(600);
  expect(wrapper.text()).toContain('00:01:30');
});

test('there is exactly one way out, and it costs one interaction', async () => {
  // The prompt reports a row that is already written; there is nothing to
  // decide. Fails if a second button appears — an acknowledgement that costs
  // two interactions is worse than no prompt at all, because it interrupts the
  // user a second time for the interruption they already had.
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const wrapper = open();
  expect(wrapper.findAll('button')).toHaveLength(1);

  await user.click(wrapper.find('[data-testid="return-dismiss"]').element);
  expect(wrapper.emitted('dismiss')).toHaveLength(1);
});

test('Escape dismisses it too', async () => {
  // The cheapest key does the only thing there is to do. Fails if ModalFrame's
  // dismissible default regresses — it was silently `false` for the whole of
  // P31C, so Escape closed nothing, and only the survey's own handler hid it.
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const wrapper = open();
  await user.keyboard('{Escape}');
  expect(wrapper.emitted('dismiss')).toHaveLength(1);
});

test('it never claims to know where the user went', () => {
  // The privacy line, in the copy rather than the schema. The prompt is the one
  // surface tempted to say "back from Discord?" — it cannot, because nothing in
  // the process knows, and the copy must not imply otherwise. Fails if the
  // wording ever suggests the app identified an application.
  const wrapper = open();
  const text = wrapper.text().toLowerCase();
  expect(text).toContain('never where you went');
  for (const word of ['app you', 'which app', 'browser', 'chrome', 'discord']) {
    expect(text, `the prompt must not name or imply an application: ${word}`).not.toContain(word);
  }
});
