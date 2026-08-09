import userEvent from '@testing-library/user-event';
import { mount } from '@vue/test-utils';
import { afterEach, expect, test } from 'vitest';
import { defineComponent, h, ref } from 'vue';

import { InteractionCounter } from './interaction-counter.js';

/**
 * The counter's own self-check.
 *
 * A silently-zero counter makes every budget test vacuously green — V2's exact
 * failure class, and the reason the Flutter build's hand-counted version was
 * worthless. These four tests are what make the numeric gate in
 * session-flow.test.ts mean anything at all.
 */

const Probe = defineComponent({
  setup() {
    const text = ref('');
    return () =>
      h('div', [
        h('button', { 'data-testid': 'b' }, 'x'),
        h('input', {
          'data-testid': 'i',
          value: text.value,
          onInput: (e: Event) => {
            text.value = (e.target as HTMLInputElement).value;
          },
        }),
      ]);
  },
});

let counter: InteractionCounter | undefined;
afterEach(() => {
  counter?.detach();
  counter = undefined;
  document.body.innerHTML = '';
});

test('a real click counts exactly one, not two', async () => {
  // Fails if `click` is counted alongside `pointerdown`: every budget would
  // read double and the ≤2 gate would look violated when it is not — or,
  // worse, someone would "fix" it by loosening the gate.
  const user = userEvent.setup();
  const wrapper = mount(Probe, { attachTo: document.body });
  counter = new InteractionCounter();
  counter.attach();

  await user.click(wrapper.find('[data-testid="b"]').element as HTMLElement);
  expect(counter.count).toBe(1);
  await user.click(wrapper.find('[data-testid="b"]').element as HTMLElement);
  expect(counter.count).toBe(2);
});

test('a real keystroke counts exactly one', async () => {
  const user = userEvent.setup();
  mount(Probe, { attachTo: document.body });
  counter = new InteractionCounter();
  counter.attach();

  await user.keyboard('4');
  expect(counter.count).toBe(1);
});

test('THE TRAP: wrapper.trigger() and a direct value assignment count ZERO', async () => {
  // This is the point of the probe.
  //
  // `wrapper.trigger('click')` dispatches ONLY a click — no pointerdown — and
  // assigning `input.value` dispatches nothing at all. Both are the DOM-shaped
  // version of Flutter's `tester.enterText`, which dispatched neither a pointer
  // nor a key event and therefore could not drive an interaction counter.
  //
  // Without this assertion, someone later "simplifies" the budget tests from
  // user-event to .trigger() and EVERY ONE OF THEM goes vacuously green while
  // still reading as a strict numeric gate. That is the failure this test
  // exists to make impossible.
  const wrapper = mount(Probe, { attachTo: document.body });
  counter = new InteractionCounter();
  counter.attach();

  await wrapper.find('[data-testid="b"]').trigger('click');
  expect(counter.count, 'trigger("click") dispatches no pointerdown').toBe(0);

  const input = wrapper.find('[data-testid="i"]').element as HTMLInputElement;
  input.value = 'typed';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  expect(counter.count, 'assigning .value dispatches no key event').toBe(0);
});

test('the counter sees events inside a subtree teleported out of the component', async () => {
  // The survey dialog teleports to `document.body`, so it is NOT inside the
  // mounted wrapper. Fails if the listener is ever moved off `document` onto
  // the component root: every interaction with the dialog — which is the only
  // thing the budget measures — would count zero.
  const user = userEvent.setup();
  const detached = document.createElement('button');
  detached.setAttribute('data-testid', 'teleported');
  document.body.appendChild(detached);
  counter = new InteractionCounter();
  counter.attach();

  await user.click(detached);
  expect(counter.count).toBe(1);
});

test('reset returns the count to zero', () => {
  counter = new InteractionCounter();
  counter.attach();
  counter.reset();
  expect(counter.count).toBe(0);
});
