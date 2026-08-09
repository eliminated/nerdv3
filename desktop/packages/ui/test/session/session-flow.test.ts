import userEvent from '@testing-library/user-event';
import { afterEach, expect, test } from 'vitest';

import { ActiveSession } from '@nerdyapp/core/domain';

import AppShell from '../../src/shell/AppShell.vue';
import { InteractionCounter } from '../support/interaction-counter.js';
import { el, mountWithStore, settle, type Mounted } from '../support/mount.js';

/**
 * THE INTERACTION BUDGET (spec §7.2), ported from `survey_flow_test.dart`.
 *
 * Phase 2's exit criterion is ≤2 interactions for the common path and exactly 1
 * to dismiss, counted MECHANICALLY from real events. Every click and keystroke
 * below goes through `user-event`, which dispatches the real pointer and key
 * sequences — `wrapper.trigger('click')` does not, and would make all of these
 * vacuously green (see interaction-counter-probe.test.ts, which pins that).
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

/** Subject → Subjects view → Start → mode → a minute of session → End. */
async function runToSurvey(m: Mounted, counter?: InteractionCounter): Promise<void> {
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
  // Attached BEFORE the End click: counting from after it would make the
  // left-edge assertion trivially zero, which is the whole thing it exists to
  // prevent.
  counter?.attach();
  await user.click(el(m, 'end'));
  await settle(m.wrapper);
}

test('the survey opens on the End click itself, costing nothing extra', async () => {
  // Pins the LEFT EDGE of the budget window. Without it a required interaction
  // could be pushed outside the window — a "rate this session?" prompt in front
  // of the dialog would leave every other budget assertion green.
  const m = mountWithStore(AppShell);
  const counter = counting();
  await runToSurvey(m, counter);

  expect(m.wrapper.find('[data-testid="survey-dialog"]').exists()).toBe(true);
  expect(counter.count, 'the End click and nothing more').toBe(1);

  // Present is not the same as REACHABLE (budget review, finding 3): a dialog
  // that opened as "How did it go? [Rate]" with the cells behind `v-show`
  // would satisfy `.exists()`, resolve the selector, and count the click —
  // costing a real user three interactions for a suite reading two.
  //
  // ITS LIMIT, stated rather than hidden: jsdom applies no stylesheet, so a
  // class-based hide is invisible to any assertion here. "The survey is usable
  // the instant it opens" therefore stays on the manual walk, consistent with
  // the spec's jsdom non-goal.
  const cell = el(m, 'focus-4');
  expect(cell.closest('[hidden]')).toBeNull();
  expect(cell.style.display).not.toBe('none');
});

test('the common survey path costs exactly two interactions and records it', async () => {
  // "exactly", never "at most". Fails if a confirmation step is added, or if
  // the optional fields acquire defaults.
  const m = mountWithStore(AppShell);
  await runToSurvey(m);
  const counter = counting();
  counter.attach();
  const user = userEvent.setup();
  await user.click(el(m, 'focus-4'));
  await user.click(el(m, 'survey-save'));
  await settle(m.wrapper);

  expect(counter.count).toBe(2);
  expect(m.fake.repos.store.surveys).toEqual([
    expect.objectContaining({
      focusRating: 4,
      comprehensionRating: null,
      difficultyRating: null,
      note: null,
    }),
  ]);
  expect(m.wrapper.find('[data-testid="survey-dialog"]').exists()).toBe(false);
  // THE RIGHT EDGE of the budget window (budget review, finding 2). A modal
  // the shell raises AFTER the save — a streak card, a "keep going?" prompt —
  // appears without an interaction, so every assertion above stays green while
  // the user pays a third click. Counting alone cannot see behind the window.
  expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(0);
});

test('the survey is dismissible in exactly one interaction and records nothing', async () => {
  // The dialog must be UNMOUNTED, not merely hidden: a "really skip?" step
  // would leave it in the tree and make dismissal cost two while every other
  // assertion stayed green. And NO sentinel row — that is the only thing
  // standing between strict streaks and a neutral 3.0 quietly qualifying every
  // day the user could not face rating.
  const m = mountWithStore(AppShell);
  await runToSurvey(m);
  const counter = counting();
  counter.attach();
  await userEvent.setup().click(el(m, 'survey-skip'));
  await settle(m.wrapper);

  expect(counter.count).toBe(1);
  expect(document.querySelector('[data-testid="survey-dialog"]')).toBeNull();
  expect(m.fake.repos.store.surveys).toEqual([]);
  expect(m.fake.repos.store.sessions[0]?.endReason).toBe('user_ended');
});

test('keyboard: a digit rates and Enter saves, in two interactions', async () => {
  // The whole point of the keyboard path: two keystrokes, no mouse journey.
  // Fails if the digit handler is dropped, or if Enter needs a focused button.
  const m = mountWithStore(AppShell);
  await runToSurvey(m);
  const counter = counting();
  counter.attach();
  const user = userEvent.setup();
  await user.keyboard('4');
  await user.keyboard('{Enter}');
  await settle(m.wrapper);

  expect(counter.count).toBe(2);
  expect(m.fake.repos.store.surveys[0]?.focusRating).toBe(4);
});

test('typing a digit into the note does not set the rating', async () => {
  // A keydown in a text field bubbles to a document-level handler in the DOM
  // exactly as it reached an ancestor in Flutter. Fails if the focus gate is
  // dropped: the '4' would silently overwrite the deliberate 2, and the user
  // would never see which number was stored.
  const m = mountWithStore(AppShell);
  await runToSurvey(m);
  const user = userEvent.setup();
  await user.click(el(m, 'focus-2'));
  await user.click(el(m, 'survey-note'));
  await user.keyboard('4');
  await user.click(el(m, 'survey-save'));
  await settle(m.wrapper);

  expect(m.fake.repos.store.surveys[0]?.focusRating).toBe(2);
  expect(m.fake.repos.store.surveys[0]?.note).toBe('4');
});

test('a rating must be chosen explicitly: Save does nothing without one', async () => {
  // Fails if Save ever defaults the mandatory rating — the row would qualify a
  // day on a number the user never gave.
  const m = mountWithStore(AppShell);
  await runToSurvey(m);
  const user = userEvent.setup();
  await user.click(el(m, 'survey-save'));
  await settle(m.wrapper);
  expect(m.wrapper.find('[data-testid="survey-dialog"]').exists()).toBe(true);
  expect(m.fake.repos.store.surveys).toEqual([]);

  await user.click(el(m, 'focus-1'));
  await user.click(el(m, 'survey-save'));
  await settle(m.wrapper);
  expect(m.fake.repos.store.surveys[0]?.focusRating).toBe(1);
});

test('a double-clicked Save writes exactly one row', async () => {
  // The fixture enforces the session_id UNIQUE constraint, so a second write
  // would be a visible DomainStateError for something the user did once. Fails
  // if the dialog's closing latch is removed.
  const m = mountWithStore(AppShell);
  await runToSurvey(m);
  const user = userEvent.setup();
  await user.click(el(m, 'focus-5'));
  const save = el(m, 'survey-save');
  await Promise.all([user.click(save), user.click(save)]);
  await settle(m.wrapper);

  expect(m.fake.repos.store.surveys).toHaveLength(1);
  expect(m.store.notice.value).toBeNull();
});

test('the survey is written against the session that just ended', async () => {
  // A decoy with BOTH a later started_at and a lexically larger id, so no
  // accidental "newest row" ordering can pass. Fails if the flow captures the
  // session id AFTER ending, or looks it up from history — both of which read
  // as obviously correct until a decoy exists.
  const m = mountWithStore(AppShell);
  const other = await m.fake.repos.subjects.create({ name: 'Decoy' });
  const decoy = ActiveSession.start({
    id: 'zzzz-decoy',
    subjectId: other,
    startedAt: new Date(m.fake.now().getTime() + 5 * 3600_000),
  });
  await m.fake.repos.sessions.insertStarted(decoy);
  await m.fake.repos.sessions.end({
    id: decoy.id,
    endedAt: new Date(decoy.startedAt.getTime() + 300_000),
    actualDurationMs: 300_000,
    totalPausedMs: 0,
  });

  await runToSurvey(m);
  const user = userEvent.setup();
  await user.click(el(m, 'focus-3'));
  await user.click(el(m, 'survey-save'));
  await settle(m.wrapper);

  expect(m.fake.repos.store.surveys[0]?.sessionId).not.toBe('zzzz-decoy');
  expect(m.fake.repos.store.surveys[0]?.sessionId).toBe(
    m.fake.repos.store.sessions.find((s) => s.id !== 'zzzz-decoy')?.id,
  );
});

test('a refused survey keeps the dialog open and says why', async () => {
  // The refusal path had no test in the Flutter build. Fails if the flow closes
  // the dialog regardless of the result — the user would walk away believing a
  // rating was kept. This is the case that caught `saveSurvey` reporting every
  // successful write as a refusal (the inverse bug) in task 15.
  const m = mountWithStore(AppShell);
  await runToSurvey(m);
  // Fail the write the way the product can: a crashed session can never be
  // surveyed (data-model.md §5.1).
  m.fake.repos.store.sessions[0]!.endReason = 'crashed';
  const user = userEvent.setup();
  await user.click(el(m, 'focus-4'));
  await user.click(el(m, 'survey-save'));
  await settle(m.wrapper);

  expect(m.wrapper.find('[data-testid="survey-dialog"]').exists()).toBe(true);
  expect(m.store.notice.value?.kind).toBe('DomainStateError');
  expect(m.fake.repos.store.surveys).toEqual([]);

  // AND THE USER CAN STILL LEAVE, for one interaction (budget review, finding
  // 1 — a Critical). The dialog's double-click latch used to be permanent, so
  // after a refusal Save, Skip and Escape all returned on their first line
  // while a fixed full-window scrim covered the notice bar's own Dismiss:
  // the window was bricked until restart, and "exactly 1 to dismiss" was
  // unsatisfiable in the one state the budget suite never entered.
  //
  // Any rejection reaches here, not just a crashed session — an IPC failure or
  // a locked database goes down the same path.
  const counter = counting();
  counter.attach();
  await user.click(el(m, 'survey-skip'));
  await settle(m.wrapper);
  expect(counter.count).toBe(1);
  expect(document.querySelector('[data-testid="survey-dialog"]')).toBeNull();
});

test('a refused survey can be corrected and re-saved without reopening anything', async () => {
  // The other half of finding 1: the latch must release, not merely allow a
  // skip. Fails if `settle` is dropped on the refusal path — the retry click
  // would be swallowed and the rating lost for good.
  const m = mountWithStore(AppShell);
  await runToSurvey(m);
  const user = userEvent.setup();
  m.fake.repos.store.sessions[0]!.endReason = 'crashed';
  await user.click(el(m, 'focus-4'));
  await user.click(el(m, 'survey-save'));
  await settle(m.wrapper);

  // The world is fixed — the session really did end normally.
  m.fake.repos.store.sessions[0]!.endReason = 'user_ended';
  await user.click(el(m, 'survey-save'));
  await settle(m.wrapper);

  expect(m.fake.repos.store.surveys).toHaveLength(1);
  expect(m.fake.repos.store.surveys[0]?.focusRating).toBe(4);
  expect(document.querySelector('[data-testid="survey-dialog"]')).toBeNull();
});

test('the mode chosen in the prompt is the mode the session records', async () => {
  // Fails if the prompt's answer is dropped and every session starts 'plain' —
  // `sessions.mode` is the only record that the user asked for a Focus session,
  // and Phase 3 reads it.
  const m = mountWithStore(AppShell);
  await runToSurvey(m);
  expect(m.fake.repos.store.sessions[0]?.mode).toBe('focused');
});

test('Not now starts nothing at all', async () => {
  // Fails if cancelling the prompt still writes a session — the user would
  // find a phantom row in Stats for a session they declined to start.
  const m = mountWithStore(AppShell);
  const user = userEvent.setup();
  await m.fake.repos.subjects.create({ name: 'Physics' });
  await m.store.subjects.reload();
  await settle(m.wrapper);
  await user.click(el(m, 'nav-subjects'));
  await settle(m.wrapper);
  await user.click(el(m, 'start-session'));
  await settle(m.wrapper);
  await user.click(el(m, 'mode-cancel'));
  await settle(m.wrapper);

  expect(m.fake.repos.store.sessions).toEqual([]);
  expect(document.querySelector('[data-testid="focus-timer"]')).toBeNull();
});
