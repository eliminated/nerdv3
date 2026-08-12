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

test('the document listener is removed on unmount', () => {
  /*
   * ASSERTED ON THE MECHANISM, not on `emitted()`.
   *
   * The first version dispatched an Escape after unmounting and expected no
   * `dismiss`. That could not fail: Vue's `emit()` returns early when
   * `instance.isUnmounted`, BEFORE the devtools hook that Test Utils records
   * through, and Test Utils drops the whole event history on unmount anyway.
   * A review proved it — a copy of this component with the `onUnmounted` body
   * deleted leaks a live document listener that provably still fires, and all
   * five tests stayed green.
   *
   * Counting the registrations is the thing that actually discriminates.
   */
  const added: unknown[] = [];
  const removed: unknown[] = [];
  const realAdd = document.addEventListener.bind(document);
  const realRemove = document.removeEventListener.bind(document);
  document.addEventListener = ((type: string, fn: unknown, opts?: unknown) => {
    if (type === 'keydown') added.push(fn);
    realAdd(type, fn as EventListener, opts as boolean);
  }) as typeof document.addEventListener;
  document.removeEventListener = ((type: string, fn: unknown, opts?: unknown) => {
    if (type === 'keydown') removed.push(fn);
    realRemove(type, fn as EventListener, opts as boolean);
  }) as typeof document.removeEventListener;

  try {
    const wrapper = open();
    mounted.length = 0;
    expect(added, 'the frame registers exactly one keydown listener').toHaveLength(1);
    wrapper.unmount();
    // The SAME function reference must come back off — removing a different
    // one silently leaves the original attached.
    expect(removed).toEqual(added);
  } finally {
    document.addEventListener = realAdd;
    document.removeEventListener = realRemove;
  }
});

test('the panel takes focus on mount, so the keyboard path works at all', () => {
  // The frame is what puts focus inside the dialog; without it the first
  // keystroke goes to whatever was focused behind it.
  const wrapper = open();
  expect(document.activeElement).toBe(wrapper.find('[role="dialog"]').element);
});
