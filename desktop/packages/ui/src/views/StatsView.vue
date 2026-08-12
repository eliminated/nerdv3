<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';

import { useStore } from '../data/store.js';
import { hhmm, hhmmss, interruptionLabel, startedAtLine } from '../data/format.js';
import {
  exampleChart,
  exampleStatsCells,
  exampleSubjectSplit,
} from '../example/example-data.js';
import MockStamp from '../shell/MockStamp.vue';

/**
 * Stats, ported from app-flutter/lib/features/stats/presentation/stats_view.dart.
 *
 * Real: the RECENT SESSIONS list, each row expanding IN PLACE to its survey and
 * interruption log — "session detail" is information, not a destination, so it
 * never becomes a route. Stamped: the stat cells, the 14-day chart and the
 * split-by-subject table, which need Phase 5's aggregates.
 */

const store = useStore();

/** Which row is expanded, if any. Only ever one, as in the Flutter notifier. */
const expanded = ref<string | null>(null);

onMounted(() => {
  void store.history.ensure();
});

function toggle(sessionId: string): void {
  if (expanded.value === sessionId) {
    expanded.value = null;
    // Evict on collapse: the next open must re-read, so a survey saved after
    // the row was first opened is visible when it is opened again.
    store.forgetSessionDetail(sessionId);
    return;
  }
  if (expanded.value !== null) store.forgetSessionDetail(expanded.value);
  expanded.value = sessionId;
  void store.sessionDetail(sessionId).ensure();
}

const detailState = computed(() => {
  const id = expanded.value;
  return id === null ? null : store.sessionDetail(id).state.value;
});

/**
 * The event list, lifted out of the template on purpose: core's
 * write-confinement guard flags the log's table name inside ANY string
 * literal, and a `v-for` attribute is a quoted string. Property access in
 * script is plain code, which the guard correctly ignores.
 */
const detailEvents = computed(() =>
  detailState.value !== null && detailState.value.status === 'ready'
    ? detailState.value.value.interruptions
    : [],
);

const CHART_MAX_HOURS = 6;
</script>

<template>
  <section class="view" data-testid="view-stats">
    <header class="head">
      <h1 class="na-h1">Stats &amp; streaks</h1>
      <p class="sub">
        Sessions, surveys and interruptions are real — open a row to see them. Streaks and
        aggregates arrive with Phase 5.
      </p>
    </header>

    <MockStamp label="planned · phase 5">
      <div class="cells">
        <div v-for="c in exampleStatsCells" :key="c.label" class="cell">
          <span class="na-kicker cell-label">{{ c.label.toUpperCase() }}</span>
          <span class="cell-value">{{ c.value }}<span class="cell-unit">{{ c.unit }}</span></span>
        </div>
      </div>

      <p class="na-kicker section-kicker">HOURS LOGGED — LAST 14 DAYS</p>
      <div class="chart">
        <div v-for="(bar, i) in exampleChart" :key="i" class="chart-col">
          <span
            class="chart-bar"
            :class="{ 'is-high': bar.hours >= 4 }"
            :style="{ height: `${String(120 * (bar.hours / CHART_MAX_HOURS))}px` }"
          />
          <span class="chart-day">{{ bar.day }}</span>
        </div>
      </div>

      <p class="na-kicker section-kicker">SPLIT BY SUBJECT — THIS MONTH</p>
      <div v-for="r in exampleSubjectSplit" :key="r.name" class="split-row">
        <span class="split-name">{{ r.name }}</span>
        <span class="split-hours">{{ r.hours }}h</span>
        <span class="split-count">{{ r.count }} sessions</span>
        <span class="split-avg">avg {{ r.avg }}</span>
      </div>
    </MockStamp>

    <p class="na-kicker section-kicker recent-head">RECENT SESSIONS</p>

    <p v-if="store.history.state.value.status === 'loading'" class="muted">Loading…</p>
    <p v-else-if="store.history.state.value.status === 'error'" class="muted">
      {{ store.history.state.value.message }}
      <button type="button" class="na-btn na-btn--ghost" @click="store.history.reload()">
        Retry
      </button>
    </p>
    <template v-else-if="store.history.state.value.status === 'ready'">
      <p v-if="store.history.state.value.value.length === 0" class="muted">No sessions yet.</p>
      <template v-for="e in store.history.state.value.value" :key="e.sessionId">
        <button
          type="button"
          class="history-row"
          data-testid="history-row"
          :aria-expanded="expanded === e.sessionId"
          @click="toggle(e.sessionId)"
        >
          <span class="chevron">{{ expanded === e.sessionId ? '▴' : '▾' }}</span>
          <span class="history-name">{{ e.subjectName }}</span>
          <span class="history-when" :class="{ 'is-crashed': e.endReason === 'crashed' }">
            {{
              e.endReason === 'crashed'
                ? `${startedAtLine(e.startedAt)} · crashed`
                : startedAtLine(e.startedAt)
            }}
          </span>
          <span class="history-duration">{{ hhmmss(e.actualDurationS * 1000) }}</span>
        </button>

        <div
          v-if="expanded === e.sessionId && detailState !== null"
          class="detail"
          data-testid="detail"
        >
          <p v-if="detailState.status !== 'ready'" class="muted">
            {{ detailState.status === 'error' ? detailState.message : 'Loading…' }}
          </p>
          <template v-else>
            <p class="na-kicker detail-kicker">SURVEY</p>
            <!-- Never a zero: a 0 here would later read as a real bad rating. -->
            <p v-if="!detailState.value.hasSurvey" class="muted">
              No survey — this session cannot qualify a streak day.
            </p>
            <p v-else class="ratings">
              <span class="rating-main">Focus {{ detailState.value.focusRating }}/5</span>
              <span v-if="detailState.value.comprehensionRating !== null">
                Comprehension {{ detailState.value.comprehensionRating }}/5
              </span>
              <span v-if="detailState.value.difficultyRating !== null">
                Difficulty {{ detailState.value.difficultyRating }}/5
              </span>
            </p>
            <p v-if="detailState.value.note !== null" class="note">{{ detailState.value.note }}</p>

            <p class="na-kicker detail-kicker">INTERRUPTIONS</p>
            <p v-if="detailEvents.length === 0" class="muted">None logged.</p>
            <div v-for="(i, idx) in detailEvents" :key="idx" class="int-row">
              <span class="na-marker int-mark" />
              <!--
                `blocked` is rendered, not merely stored. data-model.md calls
                it the field by which focus modes get evaluated, and until
                P32A nothing read it — so hard-coding or inverting it left the
                whole suite green. A value with no reader cannot be checked.
              -->
              <span class="int-label">
                {{ interruptionLabel(i.kind) }}
                <span v-if="i.kind === 'exit_attempt'" class="int-outcome">
                  {{ i.blocked ? '· stayed' : '· left' }}
                </span>
              </span>
              <span class="int-when">
                {{ i.durationS === null ? hhmm(i.occurredAt) : `${i.durationS}s` }}
              </span>
            </div>
          </template>
        </div>
      </template>
    </template>
  </section>
</template>

<style scoped>
.view {
  padding: 30px 36px 60px;
  overflow-y: auto;
  height: 100%;
}

.head {
  border-bottom: 2px solid var(--na-ink);
  padding-bottom: 14px;
  margin-bottom: 22px;
}

.sub {
  margin: 4px 0 0;
  font-size: 13px;
  color: var(--na-faint);
}

.muted {
  font-size: 12.5px;
  color: var(--na-faint);
}

.cells {
  display: flex;
}

.cell {
  flex: 1;
  display: flex;
  flex-direction: column;
  padding: 4px 14px;
  border-right: 1px solid var(--na-rule);
}

.cell:last-child {
  border-right: 0;
}

.cell-label {
  font-size: 9px;
  color: var(--na-faint);
}

.cell-value {
  font-size: 28px;
  font-weight: 800;
  line-height: 1.1;
}

.cell-unit {
  font-size: 12px;
  font-weight: 400;
}

.section-kicker {
  margin: 26px 0 12px;
  color: var(--na-faint);
}

.chart {
  display: flex;
  align-items: flex-end;
  gap: 6px;
  height: 140px;
}

.chart-col {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  justify-content: flex-end;
  gap: 4px;
  height: 100%;
}

.chart-bar {
  display: block;
  background: var(--na-ink);
}

.chart-bar.is-high {
  background: var(--na-accent);
}

.chart-day {
  font-size: 9px;
  color: var(--na-faint-soft);
  text-align: center;
}

.split-row {
  display: flex;
  align-items: center;
  border-top: 1px solid var(--na-rule);
  padding: 8px 0;
}

.split-name {
  flex: 1;
  font-size: 13px;
  font-weight: 600;
}

.split-hours {
  width: 70px;
  font-size: 12.5px;
}

.split-count {
  width: 90px;
  font-size: 12px;
  color: var(--na-faint);
}

.split-avg {
  font-size: 12px;
  color: var(--na-faint);
}

.recent-head {
  margin-top: 30px;
}

.history-row {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  border: 0;
  border-top: 1px solid var(--na-rule);
  padding: 10px 0;
  background: none;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.chevron {
  font-size: 11px;
  color: var(--na-faint-soft);
}

.history-name {
  flex: 1;
  font-size: 13.5px;
  font-weight: 600;
}

.history-when {
  font-size: 12px;
  color: var(--na-faint);
}

.history-when.is-crashed {
  color: var(--na-accent-700);
}

.history-duration {
  margin-left: 18px;
  font-size: 13px;
  font-weight: 800;
}

.detail {
  margin-bottom: 6px;
  padding: 10px 14px 12px;
  background: var(--na-surface);
}

.detail-kicker {
  margin: 0 0 6px;
  color: var(--na-faint);
}

.ratings + .detail-kicker,
.muted + .detail-kicker,
.note + .detail-kicker {
  margin-top: 14px;
}

.ratings {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 18px;
  margin: 0;
  font-size: 12.5px;
}

.rating-main {
  font-weight: 600;
}

.note {
  margin: 6px 0 0;
  font-size: 12.5px;
  font-style: italic;
  color: var(--na-faint-strong);
}

.int-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 3px;
}

.int-mark {
  width: 7px;
  height: 7px;
  background: var(--na-accent);
}

.int-label {
  flex: 1;
  font-size: 12.5px;
}

.int-outcome {
  color: var(--na-faint);
}

.int-when {
  font-size: 11.5px;
  color: var(--na-faint);
}
</style>
