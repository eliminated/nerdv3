<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';

import { ActiveSession } from '@nerdyapp/core/domain';

import { useStore } from '../data/store.js';
import { hhmmss } from '../data/format.js';

/**
 * The in-session screen, ported from
 * app-flutter/lib/features/session/presentation/focus_bar.dart.
 *
 * It renders over the shell whenever a session is live — a full-window overlay
 * rather than a route, because there is no router.
 *
 * A CLOCK, NOT A COUNTER (architecture.md §3.4): the interval below exists only
 * to repaint. Elapsed time is recomputed from the session's stored timestamps
 * on every paint via `ActiveSession.restore(snapshot).elapsedMs(now)` — never
 * accumulated. `ActiveSession` comes from `@nerdyapp/core/domain`, not the
 * package root: the root drags `node:sqlite` into a browser bundle.
 */

const store = useStore();

onMounted(() => {
  void store.activeSession.ensure();
  void store.subjects.ensure();
});

const snapshot = computed(() =>
  store.activeSession.state.value.status === 'ready' ? store.activeSession.state.value.value : null,
);

const session = computed(() =>
  snapshot.value === null ? null : ActiveSession.restore(snapshot.value),
);

const subjectName = computed(() => {
  const s = session.value;
  if (s === null || store.subjects.state.value.status !== 'ready') return '';
  return store.subjects.state.value.value.find((row) => row.id === s.subjectId)?.name ?? '';
});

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

const elapsed = computed(() => {
  const s = session.value;
  return s === null ? 0 : s.elapsedMs(new Date(now.value));
});

const pausedSoFar = computed(() => {
  const s = session.value;
  return s === null ? 0 : s.totalPausedMs(new Date(now.value));
});

/**
 * Ending is the SHELL's job, not this component's: the survey has to attach to
 * the session that just ended and must outlive this overlay, which unmounts the
 * instant the session is gone. FocusBar asks; the shell captures the id, ends,
 * and opens the survey.
 */
const emit = defineEmits<{ end: [] }>();

/**
 * End must latch: a second activation inside the end's await window ran the end
 * path twice in the Flutter build and unwound the whole shell. The latch is
 * never released — this component is unmounted by the end it just asked for.
 */
const ending = ref(false);

function end(): void {
  if (ending.value) return;
  ending.value = true;
  emit('end');
}

/** The self-report count, straight from the mutation's return (spec §4.4). */
const reportCount = ref(0);

watch(
  () => snapshot.value?.id,
  () => {
    reportCount.value = 0;
  },
);

async function reportDistraction(): Promise<void> {
  reportCount.value = await store.logSelfReport();
}
</script>

<template>
  <div v-if="session !== null" class="focus-bar" data-testid="focus-bar">
    <div class="center">
      <div class="inner">
        <div class="subject-line">
          <span class="na-marker subject-mark" />
          <span class="na-kicker subject-name">{{ subjectName.toUpperCase() }}</span>
          <span v-if="session.mode === 'focused'" class="na-kicker chip chip--focus">FOCUS</span>
          <span v-if="session.isPaused" class="na-kicker chip chip--paused">PAUSED</span>
        </div>

        <p class="timer" data-testid="focus-timer">{{ hhmmss(elapsed) }}</p>

        <hr class="na-rule-2" />
        <p class="paused-line">Paused so far {{ hhmmss(pausedSoFar) }}</p>

        <div class="actions">
          <button
            type="button"
            class="na-btn"
            data-testid="toggle-pause"
            @click="store.togglePause()"
          >
            {{ session.isPaused ? 'Resume' : 'Pause' }}
          </button>
          <button
            type="button"
            class="na-btn na-btn--primary"
            data-testid="end"
            :disabled="ending"
            @click="end"
          >
            End session
          </button>
          <!--
            One click, no chooser and no free text: the log records that a
            distraction happened, never what it was (data-model.md §3.6).
          -->
          <button
            type="button"
            class="na-btn"
            data-testid="self-report"
            @click="reportDistraction"
          >
            I got distracted
          </button>
          <span v-if="reportCount > 0" class="report-count" data-testid="self-report-count">
            logged ×{{ reportCount }}
          </span>
        </div>
      </div>
    </div>

    <!--
      Focused sessions only, and REAL — no stamp, because this claims nothing.
      It replaces the held-back strip, which promised a count of suppressed
      notifications that Windows will not let any app produce (R1).
    -->
    <div v-if="session.mode === 'focused'" class="dnd-strip">
      <p class="na-kicker dnd-kicker">NOTIFICATIONS</p>
      <p class="dnd-copy">
        Windows doesn't let apps turn on Do Not Disturb. Turn it on here.
      </p>
      <button
        type="button"
        class="na-btn na-btn--ghost dnd-open"
        data-testid="open-dnd"
        @click="store.openDndSettings()"
      >
        Open Windows settings
      </button>
    </div>
  </div>
</template>

<style scoped>
.focus-bar {
  position: fixed;
  inset: 0;
  /* Layering contract: shell 0 · session overlay 100 · dialogs 200. Dialogs
     must stay above this, or the exit prompt renders underneath it. */
  z-index: 100;
  display: flex;
  flex-direction: column;
  background: var(--na-ground);
}

.center {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 0;
}

.inner {
  width: 100%;
  max-width: 900px;
  padding: 0 40px;
}

.subject-line {
  display: flex;
  align-items: center;
  gap: 10px;
}

.subject-mark {
  width: 11px;
  height: 11px;
  background: var(--na-accent);
}

.subject-name {
  font-size: 11px;
}

.chip {
  padding: 2px 7px;
  font-size: 9px;
  color: var(--na-ground);
}

.chip--focus {
  background: var(--na-accent);
}

.chip--paused {
  background: var(--na-ink);
}

.timer {
  margin: 18px 0 10px;
  font-size: 96px;
  font-weight: 800;
  line-height: 1;
  letter-spacing: -2px;
  font-variant-numeric: tabular-nums;
}

.paused-line {
  margin: 6px 0 28px;
  font-size: 11.5px;
  color: var(--na-faint-soft);
}

/* flex-wrap, not a row: the action set must survive a narrow window. */
.actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 12px;
}

.report-count {
  font-size: 11.5px;
  color: var(--na-faint-soft);
}

.dnd-strip {
  flex: none;
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 6px 14px;
  border-top: 1px solid var(--na-rule);
  margin: 0 24px;
  padding: 12px 0 18px;
}

.dnd-kicker {
  margin: 0;
  color: var(--na-faint);
}

.dnd-copy {
  flex: 1;
  min-width: 260px;
  margin: 0;
  font-size: 12px;
  color: var(--na-faint-strong);
}

.dnd-open {
  font-size: 12px;
  text-decoration: underline;
}
</style>
