import { mount } from '@vue/test-utils';
import { expect, test } from 'vitest';

import GoalsView from '../../src/views/GoalsView.vue';
import LibraryView from '../../src/views/LibraryView.vue';
import ScheduleView from '../../src/views/ScheduleView.vue';

test.each([
  ['Schedule', ScheduleView],
  ['Goals', GoalsView],
  ['Library', LibraryView],
])('%s renders entirely inside a stamp', (_name, view) => {
  // Complements the source-level guard in honesty.test.ts with a RENDERED
  // check: these three views are 100% placeholder, so any content outside the
  // stamp is content the app is claiming it can do. Fails if the stamp is
  // removed or the view renders a sibling section beside it.
  const wrapper = mount(view);
  expect(wrapper.findAll('[data-mock-stamp]')).toHaveLength(1);
  const stamped = wrapper.find('[data-mock-stamp]').text();
  expect(wrapper.text().replace(stamped, '').trim()).toBe('');
});
