import { expect, test } from 'vitest';

import AppShell from '../../src/shell/AppShell.vue';
import { mountWithStore, settle } from '../support/mount.js';

test('the sidebar shows seven destinations and switches the view', async () => {
  // Fails if a destination is dropped or the switcher stops responding — the
  // shell would still render, showing only Today, and look fine.
  const { wrapper } = mountWithStore(AppShell);
  await settle(wrapper);

  expect(wrapper.findAll('[data-testid^="nav-"]')).toHaveLength(7);
  expect(wrapper.find('[data-testid="view-today"]').exists()).toBe(true);

  await wrapper.find('[data-testid="nav-subjects"]').trigger('click');
  await settle(wrapper);
  expect(wrapper.find('[data-testid="view-subjects"]').exists()).toBe(true);
  expect(wrapper.find('[data-testid="view-today"]').exists()).toBe(false);
});

test('every destination reachable from the sidebar renders its own view', async () => {
  // Fails if two destinations point at the same component — which is exactly
  // what a copy-paste in the DESTINATIONS list produces, and which nothing else
  // here would catch.
  const { wrapper } = mountWithStore(AppShell);
  await settle(wrapper);

  for (const slug of [
    'today',
    'schedule',
    'subjects',
    'goals',
    'stats',
    'library',
    'settings',
  ]) {
    await wrapper.find(`[data-testid="nav-${slug}"]`).trigger('click');
    await settle(wrapper);
    expect(
      wrapper.find(`[data-testid="view-${slug}"]`).exists(),
      `nav-${slug} must show view-${slug}`,
    ).toBe(true);
  }
});

test('Settings is the last destination, pinned below the others', async () => {
  // The Dart shell treated Settings as index === destinations.length, sitting
  // under a spacer. Fails if it is folded into the main list, which changes
  // both the order and the layout.
  const { wrapper } = mountWithStore(AppShell);
  await settle(wrapper);
  const slugs = wrapper
    .findAll('[data-testid^="nav-"]')
    .map((n) => n.attributes('data-testid'));
  expect(slugs).toEqual([
    'nav-today',
    'nav-schedule',
    'nav-subjects',
    'nav-goals',
    'nav-stats',
    'nav-library',
    'nav-settings',
  ]);
});

test('collapsing the sidebar hides the labels but keeps every destination', async () => {
  // Fails if collapsing removes rows rather than labels — the sidebar would
  // become unusable at 56px instead of becoming an icon rail.
  const { wrapper } = mountWithStore(AppShell);
  await settle(wrapper);
  expect(wrapper.find('[data-testid="nav-subjects"]').text()).toContain('Subjects');

  await wrapper.find('[data-testid="sidebar-toggle"]').trigger('click');
  await settle(wrapper);
  expect(wrapper.findAll('[data-testid^="nav-"]')).toHaveLength(7);
  expect(wrapper.find('[data-testid="nav-subjects"]').text()).toBe('');

  await wrapper.find('[data-testid="sidebar-toggle"]').trigger('click');
  await settle(wrapper);
  expect(wrapper.find('[data-testid="nav-subjects"]').text()).toContain('Subjects');
});

test('a failed mutation surfaces a dismissible notice', async () => {
  // The SnackBar's replacement. Fails if the store's notice is not rendered: a
  // rejected write is then completely silent, which is how the Flutter build
  // once lost a rating the user had already given.
  const { wrapper, store } = mountWithStore(AppShell);
  await settle(wrapper);
  expect(wrapper.find('[data-testid="notice"]').exists()).toBe(false);

  await store.createSubject({ name: '   ', color: null, source: 'self', sourceName: null });
  await settle(wrapper);
  expect(wrapper.find('[data-testid="notice"]').text()).toContain('empty');

  await wrapper.find('[data-testid="notice-dismiss"]').trigger('click');
  await settle(wrapper);
  expect(wrapper.find('[data-testid="notice"]').exists()).toBe(false);
});

test('the gamification strip in the status bar is stamped', async () => {
  // Streak and XP are placeholder numbers. Fails if the stamp is dropped: the
  // status bar would assert a 23-day streak the app cannot compute until
  // Phase 5.
  const { wrapper } = mountWithStore(AppShell);
  await settle(wrapper);
  const stamped = wrapper.find('.status [data-mock-stamp]');
  expect(stamped.exists()).toBe(true);
  expect(stamped.text()).toContain('48,210');
});
