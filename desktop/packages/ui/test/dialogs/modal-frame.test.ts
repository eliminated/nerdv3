import { mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, expect, test } from 'vitest';

import ModalFrame from '../../src/dialogs/ModalFrame.vue';

/**
 * The shared dialog frame's own contract.
 *
 * It had none until P32A, and the gap hid a real defect: Vue casts an ABSENT
 * Boolean prop to `false`, so `dismissible` was never `undefined`, the
 * `!== false` guard was permanently false, and Escape dismissed NOTHING for
 * every dialog that relied on the frame instead of handling the key itself —
 * the subject dialog, the confirm dialog, the mode prompt. The one dialog with
 * an Escape test brought its own handler, so the suite stayed green.
 */

const mounted: VueWrapper[] = [];
function open(props: Record<string, unknown> = {}): VueWrapper {
  // Unmounted rather than wiped: the frame focuses its panel, and clearing the
  // body would leave `document.activeElement` null for the next test.
  const wrapper = mount(ModalFrame, {
    props: { kicker: 'K', title: 'T', ...props },
    attachTo: document.body,
  });
  mounted.push(wrapper);
  return wrapper;
}
const escape = (): void => {
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
};

afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount();
});

test('Escape dismisses by default — the prop being absent means dismissible', () => {
  // THE REGRESSION. Fails against the shipped P31C frame, where an omitted
  // Boolean prop arrived as `false` and the guard swallowed every Escape.
  const wrapper = open();
  escape();
  expect(wrapper.emitted('dismiss')).toHaveLength(1);
});

test('Escape is refused when dismissal must be deliberate', () => {
  // The survey passes this, because losing a rating to a stray keypress is
  // worse than an extra click. Fails if the opt-out stops working.
  const wrapper = open({ dismissible: false });
  escape();
  expect(wrapper.emitted('dismiss')).toBeUndefined();
});

test('other keys never dismiss', () => {
  // Fails if the handler ever stops checking which key it got.
  const wrapper = open();
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
  expect(wrapper.emitted('dismiss')).toBeUndefined();
});

test('the listener is removed on unmount', () => {
  // Fails if the document listener outlives the dialog: a later Escape would
  // reach a dead component, and the listeners would accumulate one per dialog
  // opened for the life of the window.
  const wrapper = open();
  wrapper.unmount();
  mounted.length = 0;
  escape();
  expect(wrapper.emitted('dismiss')).toBeUndefined();
});

test('the panel takes focus on mount, so the keyboard path works at all', () => {
  // The frame is what puts focus inside the dialog; without it the first
  // keystroke goes to whatever was focused behind it.
  const wrapper = open();
  expect(document.activeElement).toBe(wrapper.find('[role="dialog"]').element);
});
