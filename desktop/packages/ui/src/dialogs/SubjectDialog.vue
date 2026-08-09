<script setup lang="ts">
import { ref } from 'vue';

// `SUBJECT_SOURCES` is a runtime value, so it comes from `/rules` — the
// package root would drag the SQLite driver into the renderer bundle.
import { SUBJECT_SOURCES } from '@nerdyapp/core/rules';
import type { SubjectRow } from '@nerdyapp/core';

import type { SubjectDraft } from '../data/gateway.js';
import { MARKER_PALETTE } from '../theme/palette.js';
import ModalFrame from './ModalFrame.vue';

/**
 * Create or edit a subject.
 *
 * IT OWNS NO STORE. It emits a draft and the view writes it — the same
 * separation the Flutter `SubjectDialog` kept, and the property the "one
 * result, one write" tests depend on: a dialog that wrote for itself would turn
 * a double-click into two inserts.
 */
const props = defineProps<{ existing?: SubjectRow | null }>();
const emit = defineEmits<{ submit: [draft: SubjectDraft]; cancel: [] }>();

const SOURCES = [...SUBJECT_SOURCES];

const name = ref(props.existing?.name ?? '');
const color = ref<string | null>(props.existing?.color ?? null);
const source = ref(props.existing?.source ?? 'self');
const sourceName = ref(props.existing?.sourceName ?? '');

/**
 * A second activation inside one frame must not emit twice. The dialog is
 * unmounted by its parent in response to this emit, but the parent's update is
 * a tick away and a fast double-click lands inside that window.
 */
const closing = ref(false);

function submit(): void {
  if (closing.value) return;
  const trimmed = name.value.trim();
  // Inert rather than defaulting: core refuses an empty name anyway, but
  // surfacing that as a notice for something the dialog can see is noise.
  if (trimmed === '') return;
  closing.value = true;
  emit('submit', {
    name: trimmed,
    color: color.value,
    source: source.value,
    sourceName: sourceName.value.trim() === '' ? null : sourceName.value.trim(),
  });
}

function cancel(): void {
  if (closing.value) return;
  closing.value = true;
  emit('cancel');
}

const pick = (hex: string): void => {
  // Clicking the chosen swatch clears it — there is no other way back to "no
  // colour", and the Dart original behaved the same way.
  color.value = color.value === hex ? null : hex;
};
</script>

<template>
  <ModalFrame
    :kicker="existing ? 'Editing' : 'New'"
    :title="existing ? 'Edit subject' : 'New subject'"
    hint="Name is required. Colour and source are how you find it later."
    @dismiss="cancel()"
  >
    <label class="field">
      <span class="na-kicker label">Name</span>
      <input
        v-model="name"
        class="na-field"
        data-testid="subject-name"
        autofocus
        @keydown.enter.prevent="submit()"
      />
    </label>

    <div class="field">
      <span class="na-kicker label">Colour</span>
      <div class="swatches">
        <button
          v-for="hex in MARKER_PALETTE"
          :key="hex"
          type="button"
          class="swatch"
          :class="{ 'is-picked': color === hex }"
          :style="{ background: hex }"
          :data-testid="`swatch-${hex}`"
          :aria-pressed="color === hex"
          @click="pick(hex)"
        >
          <span v-if="color === hex" class="tick">✓</span>
        </button>
      </div>
    </div>

    <label class="field">
      <span class="na-kicker label">Source</span>
      <select v-model="source" class="na-field" data-testid="subject-source">
        <option v-for="s in SOURCES" :key="s" :value="s">{{ s }}</option>
      </select>
    </label>

    <label class="field">
      <span class="na-kicker label">Source name (e.g. Udemy)</span>
      <input
        v-model="sourceName"
        class="na-field"
        data-testid="subject-source-name"
        @keydown.enter.prevent="submit()"
      />
    </label>

    <template #actions>
      <span class="spacer" />
      <button type="button" class="na-btn" data-testid="subject-cancel" @click="cancel()">
        Cancel
      </button>
      <button
        type="button"
        class="na-btn na-btn--primary"
        data-testid="subject-submit"
        :disabled="name.trim() === ''"
        @click="submit()"
      >
        {{ existing ? 'Save' : 'Create' }}
      </button>
    </template>
  </ModalFrame>
</template>

<style scoped>
.field {
  display: block;
  margin-bottom: 16px;
}

.label {
  display: block;
  margin-bottom: 6px;
  color: var(--na-faint);
}

.field .na-field {
  width: 100%;
}

.swatches {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.swatch {
  width: 28px;
  height: 28px;
  border: 0;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
}

.swatch.is-picked {
  outline: 2px solid var(--na-ink);
  outline-offset: 2px;
}

.tick {
  color: var(--na-ground);
  font-size: 14px;
  line-height: 1;
}

.spacer {
  flex: 1;
}
</style>
