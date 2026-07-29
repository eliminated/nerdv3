import { mount, type VueWrapper } from '@vue/test-utils';
import { defineComponent, h, type Component } from 'vue';

import { createStore, provideStore, type Store } from '../../src/data/store.js';
import { createFakeGateway, type FakeGateway } from './fake-gateway.js';

export interface Mounted {
  wrapper: VueWrapper;
  store: Store;
  fake: FakeGateway;
}

/**
 * Mounts a component under a real store backed by the fixture repositories.
 *
 * Every assertion therefore runs against the real rules: a refusal here is the
 * refusal the product gives, carrying the kind the product carries. A
 * hand-written stub would agree with whatever the component expected, which is
 * the opposite of a test.
 *
 * `attachTo: document.body` is load-bearing rather than tidiness — the
 * interaction counter listens on `document`, and events dispatched into a
 * detached wrapper never reach it.
 */
export function mountWithStore(component: Component, fake = createFakeGateway()): Mounted {
  const store = createStore(fake.gateway);
  const Host = defineComponent({
    name: 'TestHost',
    setup() {
      provideStore(store);
      return () => h(component);
    },
  });
  return { wrapper: mount(Host, { attachTo: document.body }), store, fake };
}

/**
 * Lets pending microtasks and the renders they cause settle.
 *
 * `nextTick` alone is not enough here: a resource load is a promise chain, and
 * `invalidate()` starts one without awaiting it, so a test that only ticked
 * would race the behaviour it is measuring. The `setTimeout(0)` drains the
 * macrotask queue between ticks.
 */
export async function settle(wrapper: VueWrapper, rounds = 3): Promise<void> {
  for (let i = 0; i < rounds; i++) {
    await new Promise((res) => setTimeout(res, 0));
    await wrapper.vm.$nextTick();
  }
}

/** The element behind a `data-testid`, for driving with user-event. */
export const el = (m: Mounted, testId: string): HTMLElement =>
  m.wrapper.get(`[data-testid="${testId}"]`).element as HTMLElement;
