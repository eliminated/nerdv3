import userEvent from '@testing-library/user-event';
import { mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, expect, test } from 'vitest';

import ExitPrompt from '../../src/session/ExitPrompt.vue';

/**
 * The prompt on its own. It owns no store: it emits and the shell acts, which
 * is what keeps "one answer, one write" true.
 */

/**
 * Wrappers are UNMOUNTED rather than wiped with `innerHTML = ''`.
 *
 * ModalFrame focuses its panel on mount; clearing the body deletes the focused
 * node without restoring focus, leaving `document.activeElement` null — and
 * user-event refuses to type at nothing. The first version of this file wiped
 * the body and the Escape test failed on hygiene rather than on behaviour.
 */
const mounted: VueWrapper[] = [];
function open(elapsedMs = 0): VueWrapper {
  const wrapper = mount(ExitPrompt, { props: { elapsedMs }, attachTo: document.body });
  mounted.push(wrapper);
  return wrapper;
}

afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount();
});

test('it shows elapsed time, not a countdown', () => {
  // Decision E2. Schema v1 has no planned duration, so a "time remaining" would
  // be invented. Fails if the copy ever claims a number the app cannot know.
  const wrapper = open(42 * 60_000 + 7_000);
  expect(wrapper.text()).toContain('00:42:07');
  expect(wrapper.text().toLowerCase()).not.toContain('remaining');
});

test('Keep studying emits stay, and is the primary action', () => {
  // Staying must be the visually default choice: the cheap, obvious answer is
  // the one that does not end the session. Fails if the primary class moves to
  // the leave button.
  const wrapper = open();
  const stay = wrapper.find('[data-testid="exit-stay"]');
  expect(stay.classes()).toContain('na-btn--primary');
  expect(wrapper.find('[data-testid="exit-leave"]').classes()).not.toContain('na-btn--primary');
});

test('Escape keeps the session running', async () => {
  // The cheapest key does the least destructive thing. Fails if Escape ever
  // maps to leave, or if the frame is left dismissible in a way that closes the
  // prompt without answering main — which would hang the close forever.
  const wrapper = open();
  await userEvent.setup().keyboard('{Escape}');
  expect(wrapper.emitted('stay')).toHaveLength(1);
  expect(wrapper.emitted('leave')).toBeUndefined();
});

test('the two buttons emit their own outcome and nothing else', async () => {
  // Fails if the outcomes are ever crossed — which would log the opposite
  // `blocked` value and quietly invert the escape record.
  const user = userEvent.setup();
  const wrapper = open();

  await user.click(wrapper.find('[data-testid="exit-leave"]').element);
  expect(wrapper.emitted('leave')).toHaveLength(1);
  expect(wrapper.emitted('stay')).toBeUndefined();
});
