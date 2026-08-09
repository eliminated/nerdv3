<script setup lang="ts">
import { ref } from 'vue';

import ModalFrame from './ModalFrame.vue';

/**
 * A destructive-action confirmation.
 *
 * Deliberately not reusable for anything non-destructive: the accept button is
 * always the accent fill, so a confirmation cannot quietly become a routine
 * prompt the user learns to click through.
 */
defineProps<{ title: string; body: string; confirmLabel: string }>();
const emit = defineEmits<{ confirm: []; cancel: [] }>();

const closing = ref(false);
const once = (fire: () => void): void => {
  if (closing.value) return;
  closing.value = true;
  fire();
};
</script>

<template>
  <ModalFrame
    kicker="Confirm"
    :title="title"
    @dismiss="
      once(() => {
        emit('cancel');
      })
    "
  >
    <p class="body">{{ body }}</p>
    <template #actions>
      <span class="spacer" />
      <button
        type="button"
        class="na-btn"
        data-testid="confirm-cancel"
        @click="
          once(() => {
            emit('cancel');
          })
        "
      >
        Cancel
      </button>
      <button
        type="button"
        class="na-btn na-btn--primary"
        data-testid="confirm-accept"
        @click="
          once(() => {
            emit('confirm');
          })
        "
      >
        {{ confirmLabel }}
      </button>
    </template>
  </ModalFrame>
</template>

<style scoped>
.body {
  margin: 0 0 6px;
  font-size: 13px;
}

.spacer {
  flex: 1;
}
</style>
