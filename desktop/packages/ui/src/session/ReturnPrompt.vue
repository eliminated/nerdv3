<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';

import type { ActiveSessionSnapshot } from '@nerdyapp/core';
import { ActiveSession } from '@nerdyapp/core/domain';

import ModalFrame from '../dialogs/ModalFrame.vue';
import { hhmmss } from '../data/format.js';

/**
 * The welcome-back dialog (P32B task 4, spec §3 item 1).
 *
 * It reports a row that has ALREADY been written: the switch-away was logged in
 * main, on the return, before this doorbell rang. So it has exactly one job and
 * exactly one control — acknowledge, and get out of the way.
 *
 * THE BUDGET: dismissal costs ONE interaction, and Escape does the same thing.
 * A prompt about an interruption that is itself an interruption is worse than
 * no prompt; it must never cost more than the escape did. That is the survey
 * budget's left-edge logic, applied to being interrupted rather than to leaving.
 *
 * Owns no store, like the survey and the exit prompt: it emits, and the shell
 * acts. There is nothing for it to write.
 *
 * Elapsed time, not a countdown (decision E2 — schema v1 has no planned
 * duration), and DERIVED on a ticker from the session's own timestamps rather
 * than handed in once. A frozen elapsed is an invented number, which is the
 * thing E2 refused, and it is the exact defect P32A's review found in the exit
 * prompt: the second prompt showed the first one's figure.
 */
const props = defineProps<{ snapshot: ActiveSessionSnapshot }>();
const emit = defineEmits<{ dismiss: [] }>();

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

// A clock, not a counter: recomputed from the session's own timestamps, with
// ActiveSession's arithmetic, so paused time is excluded here exactly as it is
// everywhere else (architecture.md §3.4).
const elapsedLine = computed(() =>
  hhmmss(ActiveSession.restore(props.snapshot).elapsedMs(new Date(now.value))),
);
</script>

<template>
  <div data-testid="return-prompt">
    <ModalFrame
      kicker="WELCOME BACK"
      title="You stepped away"
      :hint="`${elapsedLine} in. Still going?`"
      @dismiss="emit('dismiss')"
    >
      <p class="body-line">
        That switch is in your log — the kind of event and how long it lasted, never where you
        went. Picking the thread back up now is the whole trick.
      </p>

      <template #actions>
        <span class="foot-note">Esc does the same thing.</span>
        <button
          type="button"
          class="na-btn na-btn--primary"
          data-testid="return-dismiss"
          @click="emit('dismiss')"
        >
          Still going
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
