<script setup lang="ts">
import { computed } from 'vue';

import ModalFrame from '../dialogs/ModalFrame.vue';
import { hhmmss } from '../data/format.js';

/**
 * The exit-friction dialog (P32A task 5). Shown when main intercepts a window
 * close during a focused session and rings the doorbell.
 *
 * Owns no store, like the survey: it emits and the shell acts. KEEP STUDYING is
 * the primary — staying must be the default-shaped, one-interaction choice
 * (the survey budget's left-edge logic, applied to leaving). Escape also stays:
 * the cheapest key does the least destructive thing.
 *
 * The copy shows ELAPSED time (decision E2): schema v1 has no planned duration,
 * and honest arithmetic beats an invented countdown.
 */

const props = defineProps<{ elapsedMs: number }>();
const emit = defineEmits<{ stay: []; leave: [] }>();

const elapsedLine = computed(() => hhmmss(props.elapsedMs));
</script>

<template>
  <div data-testid="exit-prompt">
    <ModalFrame
      kicker="LEAVING?"
      title="This session is still running"
      :hint="`${elapsedLine} in. Closing the app ends it — after the survey.`"
      @dismiss="emit('stay')"
    >
      <p class="body-line">
        Ending now still counts the time you put in, and you rate the session on the way out.
        Escapes are part of your record either way — that is what the log is for.
      </p>

      <template #actions>
        <span class="foot-note">Esc keeps the session running.</span>
        <button type="button" class="na-btn" data-testid="exit-leave" @click="emit('leave')">
          End session and leave
        </button>
        <button
          type="button"
          class="na-btn na-btn--primary"
          data-testid="exit-stay"
          @click="emit('stay')"
        >
          Keep studying
        </button>
      </template>
    </ModalFrame>
  </div>
</template>

<style scoped>
.body-line {
  margin: 0 0 6px;
  font-size: 12.5px;
  color: var(--na-faint-strong);
}

.foot-note {
  flex: 1;
  font-size: 11.5px;
  color: var(--na-faint-soft);
}
</style>
