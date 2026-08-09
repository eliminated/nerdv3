import userEvent from '@testing-library/user-event';
import { mount } from '@vue/test-utils';
import { afterEach, expect, test } from 'vitest';

import SurveyDialog from '../../src/session/SurveyDialog.vue';

/**
 * The dialog on its own, with no store behind it. It emits a result; the flow
 * writes it. These tests pin the dialog's own rules — the interaction BUDGET is
 * measured against the whole flow, in session-flow.test.ts.
 */

afterEach(() => {
  document.body.innerHTML = '';
});

test('Save is inert until the mandatory rating is chosen', async () => {
  // Fails if Save ever emits without a rating — which is the moment a neutral
  // sentinel row starts qualifying days the user never rated.
  const wrapper = mount(SurveyDialog, { attachTo: document.body });
  await wrapper.find('[data-testid="survey-save"]').trigger('click');
  expect(wrapper.emitted('save')).toBeUndefined();

  await wrapper.find('[data-testid="focus-3"]').trigger('click');
  await wrapper.find('[data-testid="survey-save"]').trigger('click');
  expect(wrapper.emitted('save')).toHaveLength(1);
});

test('a double-clicked Save emits exactly once', async () => {
  // Fails if the closing latch is removed: two emits become two writes, and
  // the second hits the session_id UNIQUE constraint — an error for something
  // the user did once.
  const wrapper = mount(SurveyDialog, { attachTo: document.body });
  await wrapper.find('[data-testid="focus-5"]').trigger('click');
  const save = wrapper.find('[data-testid="survey-save"]');
  await save.trigger('click');
  await save.trigger('click');
  expect(wrapper.emitted('save')).toHaveLength(1);
});

test('the optional fields default to null, not to a value', async () => {
  // Fails if comprehension/difficulty are seeded with 3, or if an untouched
  // note emits '' — every session would then carry ratings the user never gave.
  const wrapper = mount(SurveyDialog, { attachTo: document.body });
  await wrapper.find('[data-testid="focus-2"]').trigger('click');
  await wrapper.find('[data-testid="survey-save"]').trigger('click');
  expect(wrapper.emitted('save')![0]![0]).toEqual({
    focusRating: 2,
    comprehensionRating: null,
    difficultyRating: null,
    note: null,
  });
});

test('the optional fields are carried when they ARE given', async () => {
  // The mirror of the test above: without it, a dialog that hard-coded null
  // for the optional ratings would pass everything else.
  const user = userEvent.setup();
  const wrapper = mount(SurveyDialog, { attachTo: document.body });
  await user.click(wrapper.find('[data-testid="focus-4"]').element);
  await user.click(wrapper.find('[data-testid="comprehension-5"]').element);
  await user.click(wrapper.find('[data-testid="difficulty-1"]').element);
  await user.click(wrapper.find('[data-testid="survey-note"]').element);
  await user.keyboard('dense');
  await user.click(wrapper.find('[data-testid="survey-save"]').element);

  expect(wrapper.emitted('save')![0]![0]).toEqual({
    focusRating: 4,
    comprehensionRating: 5,
    difficultyRating: 1,
    note: 'dense',
  });
});

test('Escape skips and emits no result', async () => {
  // Fails if Escape reaches ModalFrame's own dismiss handler as well: skip
  // would fire twice, and only the latch would be hiding it.
  const wrapper = mount(SurveyDialog, { attachTo: document.body });
  await userEvent.setup().keyboard('{Escape}');
  expect(wrapper.emitted('skip')).toHaveLength(1);
  expect(wrapper.emitted('save')).toBeUndefined();
});

test('Enter on a focused button activates THAT button, not Save', async () => {
  // Fails if the keyboard handler answers Enter unconditionally: a user who
  // tabbed to Skip and pressed Enter would silently save instead — the DOM
  // form of the `hasPrimaryFocus` check the Flutter version needed.
  const user = userEvent.setup();
  const wrapper = mount(SurveyDialog, { attachTo: document.body });
  await user.click(wrapper.find('[data-testid="focus-3"]').element);
  (wrapper.find('[data-testid="survey-skip"]').element as HTMLButtonElement).focus();
  await user.keyboard('{Enter}');

  expect(wrapper.emitted('skip')).toHaveLength(1);
  expect(wrapper.emitted('save')).toBeUndefined();
});
