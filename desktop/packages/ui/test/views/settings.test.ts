import { expect, test } from 'vitest';

import SettingsView from '../../src/views/SettingsView.vue';
import { mountWithStore, settle } from '../support/mount.js';

test('a cancelled backup says so instead of claiming success', async () => {
  // The fake gateway returns null. Fails if the view reports a path regardless
  // — the user would believe a backup exists that does not.
  const { wrapper } = mountWithStore(SettingsView);
  await settle(wrapper);
  await wrapper.find('[data-testid="backup"]').trigger('click');
  await settle(wrapper);
  expect(wrapper.find('[data-testid="backup-status"]').text()).toContain('cancelled');
});
