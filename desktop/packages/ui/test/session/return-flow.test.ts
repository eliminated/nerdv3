import userEvent from '@testing-library/user-event';
import { afterEach, expect, test } from 'vitest';

import AppShell from '../../src/shell/AppShell.vue';
import { InteractionCounter } from '../support/interaction-counter.js';
import { el, mountWithStore, settle, type Mounted } from '../support/mount.js';

/**
 * The return prompt through the shell (P32B task 4).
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

/** A live focused session, nothing else on screen. */
async function withFocusedSession(m: Mounted): Promise<void> {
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
}

test('the app_switch doorbell raises the return prompt', async () => {
  // Fails if the shell ignores the kind this whole slice produces — the escape
  // would be recorded and the user would never learn it had been.
  const m = mountWithStore(AppShell);
  await withFocusedSession(m);

  m.fake.emitSessionEvent('app_switch');
  await settle(m.wrapper);

  expect(m.wrapper.find('[data-testid="return-prompt"]').exists()).toBe(true);
  // The elapsed FIGURE is asserted in return-prompt.test.ts, under fake timers.
  // It cannot be checked here: the prompt reads the real `Date.now()` while the
  // fake gateway keeps its own clock, so the two are years apart by design.
  expect(m.wrapper.text()).toContain('Still going');
});

test('device_locked and exit_attempt do NOT raise it', async () => {
  /*
   * Three kinds now travel the one channel. Fails if the shell reacts to
   * whatever arrives: `device_locked` would raise a dialog decision F2 chose
   * not to show, and `exit_attempt` would raise the WRONG dialog — an
   * acknowledgement in place of the question about closing the window, which
   * would leave main blocking the close with nothing on screen to answer it.
   */
  const m = mountWithStore(AppShell);
  await withFocusedSession(m);

  m.fake.emitSessionEvent('device_locked');
  await settle(m.wrapper);
  expect(m.wrapper.find('[data-testid="return-prompt"]').exists()).toBe(false);

  m.fake.emitSessionEvent('exit_attempt');
  await settle(m.wrapper);
  expect(m.wrapper.find('[data-testid="return-prompt"]').exists()).toBe(false);
  expect(m.wrapper.find('[data-testid="exit-prompt"]').exists()).toBe(true);
});

test('dismissal costs exactly one interaction and writes nothing', async () => {
  // The row was written by main on the return; there is nothing for the
  // renderer to record. Fails if a confirmation is put in front of the
  // acknowledgement, or if the prompt starts calling a gateway method — the
  // escape must never cost the user more attention than the escape did.
  const m = mountWithStore(AppShell);
  await withFocusedSession(m);
  m.fake.emitSessionEvent('app_switch');
  await settle(m.wrapper);
  m.fake.calls.length = 0;

  const counter = counting();
  counter.attach();
  await userEvent.setup().click(el(m, 'return-dismiss'));
  await settle(m.wrapper);

  expect(counter.count).toBe(1);
  expect(m.wrapper.find('[data-testid="return-prompt"]').exists()).toBe(false);
  expect(m.fake.calls, 'an acknowledgement is not a write').toEqual([]);
  // And the session is untouched — this dialog ends nothing.
  expect(m.wrapper.find('[data-testid="focus-timer"]').exists()).toBe(true);
  expect(m.fake.repos.store.sessions[0]?.endReason).toBeNull();
});

test('it never covers a decision the user still owes', async () => {
  // Reachable: the exit prompt is up, the user switches away, comes back.
  // Fails if the suppression is dropped — the acknowledgement would land on top
  // of the question about closing the window, both at z-index 200, and the user
  // would answer whichever one happened to paint last.
  const m = mountWithStore(AppShell);
  await withFocusedSession(m);
  const user = userEvent.setup();

  m.fake.emitSessionEvent('exit_attempt');
  await settle(m.wrapper);
  m.fake.emitSessionEvent('app_switch');
  await settle(m.wrapper);

  expect(m.wrapper.find('[data-testid="exit-prompt"]').exists()).toBe(true);
  expect(m.wrapper.find('[data-testid="return-prompt"]').exists()).toBe(false);

  // …and it is not lost: answering the decision lets it through.
  await user.click(el(m, 'exit-stay'));
  await settle(m.wrapper);
  expect(m.wrapper.find('[data-testid="return-prompt"]').exists()).toBe(true);
});

test('a doorbell arriving during the survey raises nothing', async () => {
  /*
   * The E4 flush writes an `app_switch` row when a session ends while the user
   * is away, so its doorbell genuinely can land while the survey is open. This
   * pins that it raises nothing over the rating.
   *
   * ⚠️ WHAT HOLDS THIS UP IS NOT THE CLAUSE ITS NAME SUGGESTS. The survey only
   * ever opens once the session has ENDED, so `liveSnapshot` is already null and
   * the flag has already been cleared by the watch — probed by deleting both
   * `!pendingExit` and `surveyFor === null` from the `v-if`, which left this
   * test green while the exit-prompt test went red. `surveyFor === null` is
   * therefore unreachable today; it is kept as a statement of intent for
   * whenever a survey and a live session can coexist, and it is NOT tested.
   */
  const m = mountWithStore(AppShell);
  await withFocusedSession(m);
  const user = userEvent.setup();

  await user.click(el(m, 'end'));
  await settle(m.wrapper);
  expect(m.wrapper.find('[data-testid="survey-dialog"]').exists()).toBe(true);

  m.fake.emitSessionEvent('app_switch');
  await settle(m.wrapper);
  expect(m.wrapper.find('[data-testid="return-prompt"]').exists()).toBe(false);
});

test('a prompt cannot outlive the session it is about', async () => {
  // The P32A defect, in a new component: a dialog left up after the session
  // ended by any other route. Fails if the flag is not cleared — the prompt
  // would sit over the shell reporting an elapsed time for a session that no
  // longer exists, with `liveSnapshot` null underneath it.
  const m = mountWithStore(AppShell);
  await withFocusedSession(m);
  const user = userEvent.setup();

  m.fake.emitSessionEvent('app_switch');
  await settle(m.wrapper);
  expect(m.wrapper.find('[data-testid="return-prompt"]').exists()).toBe(true);

  await user.click(el(m, 'end'));
  await settle(m.wrapper);
  await user.click(el(m, 'survey-skip'));
  await settle(m.wrapper);

  expect(m.wrapper.find('[data-testid="return-prompt"]').exists()).toBe(false);
});
