import { expect, test } from 'vitest';

import SubjectsView from '../../src/views/SubjectsView.vue';
import { mountWithStore, settle, type Mounted } from '../support/mount.js';

/**
 * Every write below lands in the REAL fixture repository through the real
 * rules, so a refusal here is the refusal the product gives.
 */

/**
 * Creates a subject, advancing the clock first.
 *
 * The advance is load-bearing, not cosmetic: `list()` orders by
 * `created_at DESC, id DESC`, so two subjects created on the same fixed clock
 * fall through to a UUID tie-break and the row order is undetermined. Two tests
 * below turn on a decoy NOT being first, and both of them passed against
 * deliberately broken code until this line existed.
 */
async function withSubject(m: Mounted, name = 'Physics'): Promise<string> {
  m.fake.advance(1000);
  const id = await m.fake.repos.subjects.create({ name });
  await m.store.subjects.reload();
  await settle(m.wrapper);
  return id;
}

/** The card index for a subject name, asserting the row order the test needs. */
function cardIndex(m: Mounted, name: string): number {
  const cards = m.wrapper.findAll('[data-testid="subject-card"]');
  const i = cards.findIndex((c) => c.text().includes(name));
  expect(i, `${name} must be on screen`).toBeGreaterThanOrEqual(0);
  return i;
}

test('creating a subject writes every field and shows it in the grid', async () => {
  // End to end: dialog → store → repository → invalidation → re-render.
  // Fails if the view drops a field, or does not invalidate after the write.
  const m = mountWithStore(SubjectsView);
  await settle(m.wrapper);

  await m.wrapper.find('[data-testid="new-subject"]').trigger('click');
  await settle(m.wrapper);
  await m.wrapper.find('[data-testid="subject-name"]').setValue('Physics');
  await m.wrapper.find('[data-testid="swatch-#4C8A50"]').trigger('click');
  await m.wrapper.find('[data-testid="subject-source"]').setValue('course');
  await m.wrapper.find('[data-testid="subject-source-name"]').setValue('Example Course');
  await m.wrapper.find('[data-testid="subject-submit"]').trigger('click');
  await settle(m.wrapper);

  const rows = await m.fake.repos.subjects.list();
  expect(rows.map((r) => [r.name, r.color, r.source, r.sourceName])).toEqual([
    ['Physics', '#4C8A50', 'course', 'Example Course'],
  ]);
  expect(m.wrapper.find('[data-testid="subject-card"]').text()).toContain('Physics');
  expect(m.wrapper.find('[data-testid="subject-card"]').text()).toContain('course · Example Course');
});

test('the create dialog is inert until a name is typed', async () => {
  // Fails if Create submits an empty draft: core would refuse it and the user
  // would get an error notice for a button that should not have been live.
  const m = mountWithStore(SubjectsView);
  await settle(m.wrapper);
  await m.wrapper.find('[data-testid="new-subject"]').trigger('click');
  await settle(m.wrapper);

  const submit = m.wrapper.find('[data-testid="subject-submit"]');
  expect((submit.element as HTMLButtonElement).disabled).toBe(true);
  await m.wrapper.find('[data-testid="subject-name"]').setValue('  ');
  await settle(m.wrapper);
  expect((submit.element as HTMLButtonElement).disabled).toBe(true);

  await m.wrapper.find('[data-testid="subject-name"]').setValue('Physics');
  await settle(m.wrapper);
  expect((submit.element as HTMLButtonElement).disabled).toBe(false);
});

test('editing writes against the edited subject, not the first one', async () => {
  // The target is created FIRST and the decoy SECOND, so the decoy — being
  // newer — sorts to row zero and the target does not. That ordering is the
  // whole test: the precondition is asserted rather than assumed, because an
  // earlier version of this test passed against a view hard-wired to row zero.
  const m = mountWithStore(SubjectsView);
  await settle(m.wrapper);
  const target = await withSubject(m, 'Physics');
  await withSubject(m, 'Decoy');

  const which = cardIndex(m, 'Physics');
  expect(which, 'the decoy must occupy row zero, or this test cannot fail').not.toBe(0);

  const cards = m.wrapper.findAll('[data-testid="subject-card"]');
  await cards[which]!.find('[data-testid="subject-menu"]').trigger('click');
  await settle(m.wrapper);
  await cards[which]!.find('[data-testid="subject-edit"]').trigger('click');
  await settle(m.wrapper);

  // The dialog opens pre-filled with the row being edited.
  expect(
    (m.wrapper.find('[data-testid="subject-name"]').element as HTMLInputElement).value,
  ).toBe('Physics');
  await m.wrapper.find('[data-testid="subject-name"]').setValue('Physics II');
  await m.wrapper.find('[data-testid="subject-submit"]').trigger('click');
  await settle(m.wrapper);

  const rows = await m.fake.repos.subjects.list();
  expect(rows.find((r) => r.id === target)?.name).toBe('Physics II');
  expect(rows.map((r) => r.name)).toContain('Decoy');
});

test('archiving moves a subject between the lists, and Restore moves it back', async () => {
  // Fails if either list is left un-invalidated: the subject appears in both,
  // or in neither.
  const m = mountWithStore(SubjectsView);
  await settle(m.wrapper);
  await withSubject(m);

  await m.wrapper.find('[data-testid="subject-menu"]').trigger('click');
  await settle(m.wrapper);
  await m.wrapper.find('[data-testid="subject-archive"]').trigger('click');
  await settle(m.wrapper);

  expect(await m.fake.repos.subjects.list({ archived: true })).toHaveLength(1);
  expect(m.wrapper.find('[data-testid="subject-card"]').exists()).toBe(false);
  expect(m.wrapper.find('[data-testid="archived-row"]').text()).toContain('Physics');

  await m.wrapper.find('[data-testid="restore"]').trigger('click');
  await settle(m.wrapper);

  expect(await m.fake.repos.subjects.list()).toHaveLength(1);
  expect(m.wrapper.find('[data-testid="subject-card"]').exists()).toBe(true);
  expect(m.wrapper.find('[data-testid="archived-row"]').exists()).toBe(false);
});

test('deleting asks first, and a cancelled delete writes nothing', async () => {
  // Fails if the confirmation is skipped. A soft delete is invisible in the UI
  // and there is no undo, so the prompt is the only thing between a misclick
  // and a subject disappearing.
  const m = mountWithStore(SubjectsView);
  await settle(m.wrapper);
  await withSubject(m);

  await m.wrapper.find('[data-testid="subject-menu"]').trigger('click');
  await settle(m.wrapper);
  await m.wrapper.find('[data-testid="subject-delete"]').trigger('click');
  await settle(m.wrapper);
  await m.wrapper.find('[data-testid="confirm-cancel"]').trigger('click');
  await settle(m.wrapper);
  expect(await m.fake.repos.subjects.list()).toHaveLength(1);

  await m.wrapper.find('[data-testid="subject-menu"]').trigger('click');
  await settle(m.wrapper);
  await m.wrapper.find('[data-testid="subject-delete"]').trigger('click');
  await settle(m.wrapper);
  await m.wrapper.find('[data-testid="confirm-accept"]').trigger('click');
  await settle(m.wrapper);
  expect(await m.fake.repos.subjects.list()).toHaveLength(0);
});

test('a refused write surfaces through the store and changes nothing', async () => {
  // The real rules, reached through the real repository. Fails if the view
  // swallows the rejection, or writes anyway.
  const m = mountWithStore(SubjectsView);
  await settle(m.wrapper);

  await m.store.createSubject({ name: 'X', color: 'red', source: 'self', sourceName: null });
  await settle(m.wrapper);

  expect(m.store.notice.value?.kind).toBe('ValidationError');
  expect(await m.fake.repos.subjects.list()).toHaveLength(0);
});

test('a subject with no colour still renders a marker', async () => {
  // Fails if the null-colour branch is dropped: the card shows a gap where the
  // marker belongs, which reads as a rendering bug rather than as "no colour".
  const m = mountWithStore(SubjectsView);
  await settle(m.wrapper);
  await withSubject(m);
  expect(m.wrapper.find('[data-testid="swatch-none"]').exists()).toBe(true);
});

test('a plain subject shows no source line', async () => {
  // source 'self' is the default and says nothing worth a line of chrome.
  // Fails if the v-if is dropped and every card grows a stray "self".
  const m = mountWithStore(SubjectsView);
  await settle(m.wrapper);
  await withSubject(m);
  expect(m.wrapper.find('[data-testid="subject-card"]').text()).not.toContain('self');
});

test('Start session… reports which subject was chosen', async () => {
  // The shell owns the flow, so the view only names the subject. Fails if it
  // emits the wrong row — which a shared handler over a v-for makes easy.
  //
  // Same ordering trap as the edit test: the wanted subject is created FIRST so
  // the decoy sorts above it, and the precondition is asserted.
  const m = mountWithStore(SubjectsView);
  await settle(m.wrapper);
  const wanted = await withSubject(m, 'Physics');
  await withSubject(m, 'Decoy');

  const which = cardIndex(m, 'Physics');
  expect(which, 'the decoy must occupy row zero, or this test cannot fail').not.toBe(0);

  const cards = m.wrapper.findAll('[data-testid="subject-card"]');
  await cards[which]!.find('[data-testid="start-session"]').trigger('click');

  const emitted = m.wrapper.findComponent(SubjectsView).emitted('start');
  expect(emitted).toHaveLength(1);
  expect((emitted![0]![0] as { id: string }).id).toBe(wanted);
});
