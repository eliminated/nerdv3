import userEvent from '@testing-library/user-event';
import { afterEach, expect, test } from 'vitest';

import AppShell from '../../src/shell/AppShell.vue';
import { InteractionCounter } from '../support/interaction-counter.js';
import { el, mountWithStore, settle, type Mounted } from '../support/mount.js';

/**
 * The exit-friction flow, end to end through the shell (P32A task 5).
 *
 * The doorbell is rung with `emitSessionEvent`, exactly as the main process
 * rings it — the renderer cannot tell the difference, which is the point of a
 * push carrying nothing but a kind.
 */

let counters: InteractionCounter[] = [];
function counting(): InteractionCounter {
  const c = new InteractionCounter();
  counters.push(c);
  return c;
}
afterEach(() => {
  for (const c of counters) c.detach();
  counters = [];
  document.body.innerHTML = '';
});

/** A live focused session, with the exit prompt up. */
async function withExitPrompt(m: Mounted): Promise<void> {
  const user = userEvent.setup();
  await m.fake.repos.subjects.create({ name: 'Physics' });
  await m.store.subjects.reload();
  await settle(m.wrapper);
  await user.click(el(m, 'nav-subjects'));
  await settle(m.wrapper);
  await user.click(el(m, 'start-session'));
  await settle(m.wrapper);
  await user.click(el(m, 'mode-focus'));
  await settle(m.wrapper);

  m.fake.advance(60_000);
  m.fake.emitSessionEvent('exit_attempt');
  await settle(m.wrapper);
}

test('the doorbell opens the prompt, and only for its own kind', async () => {
  // Fails if the shell reacts to any pushed kind: P32B pushes app_switch down
  // this same channel, and it must not raise an exit prompt.
  const m = mountWithStore(AppShell);
  await withExitPrompt(m);
  expect(m.wrapper.find('[data-testid="exit-prompt"]').exists()).toBe(true);

  await userEvent.setup().click(el(m, 'exit-stay'));
  await settle(m.wrapper);
  m.fake.emitSessionEvent('app_switch');
  await settle(m.wrapper);
  expect(m.wrapper.find('[data-testid="exit-prompt"]').exists()).toBe(false);
});

test('Keep studying costs exactly one interaction and keeps the session', async () => {
  // The left-edge logic of the survey budget, applied to leaving: the cheapest
  // answer must be the one that does not end the session. Fails if a
  // confirmation step is put in front of staying.
  const m = mountWithStore(AppShell);
  await withExitPrompt(m);

  const counter = counting();
  counter.attach();
  await userEvent.setup().click(el(m, 'exit-stay'));
  await settle(m.wrapper);

  expect(counter.count).toBe(1);
  expect(m.wrapper.find('[data-testid="exit-prompt"]').exists()).toBe(false);
  expect(m.fake.calls).toContain('resolveExitAttempt:true');
  // Still in session: the timer is on screen and nothing ended.
  expect(m.wrapper.find('[data-testid="focus-timer"]').exists()).toBe(true);
  expect(m.fake.repos.store.sessions[0]?.endReason).toBeNull();
  expect(m.fake.calls).not.toContain('completeExit');
});

test('leaving runs resolve, then the survey, then the close — in that order', async () => {
  // THE ORDERING THIS FLOW EXISTS FOR. The window must not close until the
  // survey has had its chance, or the user loses the rating they were about to
  // give. Asserted as call ORDER on the gateway, not as "all three happened":
  // fails if completeExit is ever called before the survey resolves.
  const m = mountWithStore(AppShell);
  await withExitPrompt(m);
  const user = userEvent.setup();

  await user.click(el(m, 'exit-leave'));
  await settle(m.wrapper);

  // The survey is up, and the window has NOT been told to close yet.
  expect(m.wrapper.find('[data-testid="survey-dialog"]').exists()).toBe(true);
  expect(m.fake.calls).not.toContain('completeExit');

  await user.click(el(m, 'focus-4'));
  await user.click(el(m, 'survey-save'));
  await settle(m.wrapper);

  const ordered = m.fake.calls.filter((c) =>
    ['resolveExitAttempt:false', 'saveSurvey', 'completeExit'].includes(c),
  );
  expect(ordered).toEqual(['resolveExitAttempt:false', 'saveSurvey', 'completeExit']);
  expect(m.fake.repos.store.sessions[0]?.endReason).toBe('user_ended');
});

test('skipping the survey still closes the window', async () => {
  // Skipping is answering. Fails if the exit approval is only released on a
  // saved survey — the user would decline to rate and find the window stuck
  // open, with no way to leave but another close.
  const m = mountWithStore(AppShell);
  await withExitPrompt(m);
  const user = userEvent.setup();

  await user.click(el(m, 'exit-leave'));
  await settle(m.wrapper);
  await user.click(el(m, 'survey-skip'));
  await settle(m.wrapper);

  expect(m.fake.calls).toContain('completeExit');
  expect(m.fake.repos.store.surveys).toEqual([]);
});

test('a REFUSED survey does not close the window', async () => {
  // The dialog stays up on a refusal (P31C's Critical), and the window must
  // wait with it. Fails if completeExit fires regardless of whether the survey
  // actually closed — the user would lose the window AND the rating.
  const m = mountWithStore(AppShell);
  await withExitPrompt(m);
  const user = userEvent.setup();

  await user.click(el(m, 'exit-leave'));
  await settle(m.wrapper);
  // Make the write fail the way the product can.
  m.fake.repos.store.sessions[0]!.endReason = 'crashed';
  await user.click(el(m, 'focus-4'));
  await user.click(el(m, 'survey-save'));
  await settle(m.wrapper);

  expect(m.wrapper.find('[data-testid="survey-dialog"]').exists()).toBe(true);
  expect(m.fake.calls).not.toContain('completeExit');
});

test('an ordinary end does not close the window', async () => {
  // No exit was approved, so nothing may close. Fails if completeExit is
  // called from the survey path unconditionally — every normal session would
  // quit the app on the way out.
  const m = mountWithStore(AppShell);
  const user = userEvent.setup();
  await m.fake.repos.subjects.create({ name: 'Physics' });
  await m.store.subjects.reload();
  await settle(m.wrapper);
  await user.click(el(m, 'nav-subjects'));
  await settle(m.wrapper);
  await user.click(el(m, 'start-session'));
  await settle(m.wrapper);
  await user.click(el(m, 'mode-focus'));
  await settle(m.wrapper);

  await user.click(el(m, 'end'));
  await settle(m.wrapper);
  await user.click(el(m, 'survey-skip'));
  await settle(m.wrapper);

  expect(m.fake.calls).not.toContain('completeExit');
});
