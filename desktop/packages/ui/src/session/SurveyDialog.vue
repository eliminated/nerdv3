<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';

import ModalFrame from '../dialogs/ModalFrame.vue';

/**
 * The post-session survey (data-model.md §3.5), ported from
 * app-flutter/lib/features/session/presentation/survey_dialog.dart.
 *
 * Only `focusRating` is mandatory. The budget is the point: TWO interactions
 * for the common path, ONE to dismiss (spec §7.2). A survey that feels like
 * homework gets skipped, and once skipped it stops being data.
 *
 * IT OWNS NO STORE. It emits a result and the flow writes it — which is what
 * keeps "one emitted result, one write" true and makes the double-click test
 * meaningful.
 */

export interface SurveyResult {
  focusRating: number;
  comprehensionRating: number | null;
  difficultyRating: number | null;
  note: string | null;
}

/**
 * `save` carries a `settle` callback the flow MUST call.
 *
 * The latch has to be held across the shell's await — that is what makes one
 * double-click one write. But the shell deliberately keeps a refused survey
 * open, and a latch that was never released left the dialog unclosable at any
 * interaction cost: Save, Skip and Escape all returned on their first line
 * while a fixed, full-window scrim covered the notice bar's own Dismiss button.
 * The window was bricked until the app restarted. Found by the independent
 * budget review; the budget suite had only ever measured a pristine dialog.
 */
const emit = defineEmits<{
  save: [result: SurveyResult, settle: (wrote: boolean) => void];
  skip: [];
}>();

const focus = ref<number | null>(null);
const comprehension = ref<number | null>(null);
const difficulty = ref<number | null>(null);
const note = ref('');
const noteRef = ref<HTMLTextAreaElement | null>(null);

/**
 * Both exits latch. Two activations inside one frame would otherwise emit
 * twice, and the second write hits the `session_id` UNIQUE constraint — a
 * visible error for something the user did once.
 */
const closing = ref(false);

const CELLS = [1, 2, 3, 4, 5] as const;

function save(): void {
  // Save is INERT without a rating, never defaulting: a defaulted focus_rating
  // would write neutral sentinel rows that quietly qualify days the user never
  // rated, which is exactly what masterplan decision 5 refuses.
  if (closing.value || focus.value === null) return;
  closing.value = true;
  emit(
    'save',
    {
      focusRating: focus.value,
      comprehensionRating: comprehension.value,
      difficultyRating: difficulty.value,
      // Empty means no note, not an empty note: a blank row would be a value
      // the user never gave.
      note: note.value.trim() === '' ? null : note.value,
    },
    (wrote) => {
      // Released only on refusal. On success this component is unmounted by the
      // shell, so releasing would be pointless; on refusal the user must be
      // able to fix the rating, retry, or leave.
      if (!wrote) closing.value = false;
    },
  );
}

function skip(): void {
  if (closing.value) return;
  closing.value = true;
  emit('skip');
}

/**
 * Digits 1–5 rate, Enter saves, Escape skips — so the common path costs two
 * keystrokes and no mouse journey.
 *
 * Listened for on `document`, because the focused element is `ModalFrame`'s
 * panel, which is this component's ANCESTOR: a `@keydown` on our own root would
 * never see the event, since keys bubble up from the focused node rather than
 * down into it.
 */
function onKeydown(e: KeyboardEvent): void {
  const active = document.activeElement;
  // Ignored entirely while the note has focus. A keydown in a text field still
  // reaches a document-level handler, so an ungated handler would let a '4'
  // typed into the note silently set the MANDATORY rating — the same defect
  // the Flutter version had to gate against.
  if (noteRef.value !== null && active === noteRef.value) return;

  if (e.key >= '1' && e.key <= '5') {
    focus.value = Number(e.key);
    e.preventDefault();
    return;
  }
  if (e.key === 'Enter') {
    // A focused button is already about to be activated by this same key;
    // running the shortcut too would make a deliberate Skip save instead.
    if (active instanceof HTMLButtonElement) return;
    save();
    e.preventDefault();
    return;
  }
  if (e.key === 'Escape') {
    skip();
    e.preventDefault();
  }
}

onMounted(() => {
  document.addEventListener('keydown', onKeydown);
});
onUnmounted(() => {
  document.removeEventListener('keydown', onKeydown);
});
</script>

<template>
  <!--
    `dismissible: false` so ModalFrame does not ALSO answer Escape: two handlers
    would call skip() twice. The latch would swallow the second, but relying on
    a latch to hide a duplicate is how the duplicate-pause bug happened.
  -->
  <div data-testid="survey-dialog">
    <ModalFrame
      kicker="POST-SESSION"
      title="How did it go?"
      hint="Press 1–5, then Enter. Escape skips."
      :dismissible="false"
    >
      <p class="na-kicker label">FOCUS — WERE YOU ACTUALLY PRESENT?</p>
      <div class="cells">
        <button
          v-for="n in CELLS"
          :key="n"
          type="button"
          class="cell cell--lg"
          :class="{ 'is-on': focus === n }"
          :data-testid="`focus-${n}`"
          :aria-pressed="focus === n"
          @click="focus = n"
        >
          {{ n }}
        </button>
      </div>

      <p class="na-kicker label label--gap">COMPREHENSION (OPTIONAL)</p>
      <div class="cells">
        <button
          v-for="n in CELLS"
          :key="n"
          type="button"
          class="cell"
          :class="{ 'is-on': comprehension === n }"
          :data-testid="`comprehension-${n}`"
          :aria-pressed="comprehension === n"
          @click="comprehension = n"
        >
          {{ n }}
        </button>
      </div>

      <p class="na-kicker label label--gap">DIFFICULTY (OPTIONAL)</p>
      <div class="cells">
        <button
          v-for="n in CELLS"
          :key="n"
          type="button"
          class="cell"
          :class="{ 'is-on': difficulty === n }"
          :data-testid="`difficulty-${n}`"
          :aria-pressed="difficulty === n"
          @click="difficulty = n"
        >
          {{ n }}
        </button>
      </div>

      <p class="na-kicker label label--gap">NOTE (OPTIONAL)</p>
      <textarea
        ref="noteRef"
        v-model="note"
        class="na-field note"
        rows="2"
        data-testid="survey-note"
      />

      <template #actions>
        <span class="foot-note">A day with no survey never qualifies for a streak.</span>
        <button type="button" class="na-btn" data-testid="survey-skip" @click="skip">Skip</button>
        <button
          type="button"
          class="na-btn na-btn--primary"
          data-testid="survey-save"
          :disabled="focus === null"
          @click="save"
        >
          Save
        </button>
      </template>
    </ModalFrame>
  </div>
</template>

<style scoped>
.label {
  margin: 0 0 7px;
  color: var(--na-faint);
}

.label--gap {
  margin-top: 18px;
}

.cells {
  display: flex;
  gap: 7px;
}

.cell {
  width: 34px;
  height: 34px;
  flex: none;
  border: 1.5px solid var(--na-ink);
  background: none;
  color: var(--na-ink);
  font: inherit;
  font-weight: 800;
  font-size: 12px;
  cursor: pointer;
}

.cell--lg {
  width: 44px;
  height: 44px;
  font-size: 16px;
}

.cell.is-on {
  background: var(--na-accent);
  border-color: var(--na-accent);
  color: var(--na-ground);
}

.note {
  width: 100%;
  margin-bottom: 6px;
  resize: vertical;
  font-family: inherit;
}

.foot-note {
  flex: 1;
  font-size: 11.5px;
  color: var(--na-faint-soft);
}
</style>
