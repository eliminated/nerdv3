<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';

import type { ActiveSessionSnapshot } from '@nerdyapp/core';
import { ActiveSession } from '@nerdyapp/core/domain';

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

/**
 * Takes the SNAPSHOT and owns its own clock, exactly as FocusBar does.
 *
 * It used to take a precomputed `elapsedMs`, and that number was wrong: the
 * shell derived it in a `computed` whose only reactive dependency was the
 * session resource, so `new Date()` never re-evaluated. The first prompt
 * showed the right figure; every later one — including the second close
 * attempt, which is exactly the case friction exists for — showed the elapsed
 * time of the FIRST. Decision E2 chose elapsed over a countdown because honest
 * arithmetic beats an invented number, and a frozen elapsed is an invented
 * number.
 */
const props = defineProps<{ snapshot: ActiveSessionSnapshot }>();
const emit = defineEmits<{ stay: []; leave: [] }>();

const now = ref(Date.now());
let ticker: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
  ticker = setInterval(() => {
    now.value = Date.now();
  }, 500);
});
onUnmounted(() => {
  if (ticker !== undefined) clearInterval(ticker);
});

// A clock, not a counter: recomputed from the session's own timestamps.
const elapsedLine = computed(() =>
  hhmmss(ActiveSession.restore(props.snapshot).elapsedMs(new Date(now.value))),
);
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
