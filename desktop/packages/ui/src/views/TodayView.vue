<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';

import type { SubjectRow } from '@nerdyapp/core';

import { useStore } from '../data/store.js';
import { dateLine } from '../data/format.js';
import {
  exampleBadges,
  exampleHeldBack,
  exampleStatStrip,
  exampleTodayRest,
  exampleUpNext,
  exampleXp,
} from '../example/example-data.js';
import MockStamp from '../shell/MockStamp.vue';

/**
 * Today, ported from app-flutter/lib/features/today/presentation/today_view.dart.
 *
 * Real: the date line and the START A SESSION card. Stamped: the stat strip
 * (phases 4–5), UP NEXT and the rest-of-today list (schedule), the
 * XP/level/badges panel (gamification), and HELD BACK WHILE YOU FOCUS (phase 3).
 */

const store = useStore();
const emit = defineEmits<{ start: [subject: SubjectRow] }>();

const chosenId = ref<string | null>(null);

onMounted(() => {
  void store.subjects.ensure();
});

const subjects = computed(() =>
  store.subjects.state.value.status === 'ready' ? store.subjects.state.value.value : null,
);

/** The picker's effective value: the chosen subject if it still exists, else the first. */
const effective = computed(() => {
  const list = subjects.value;
  if (list === null || list.length === 0) return null;
  return list.some((s) => s.id === chosenId.value) ? chosenId.value : list[0]!.id;
});

/**
 * Asks the shell to start, rather than starting.
 *
 * The mode is a per-session choice, so the prompt has to come first — and the
 * shell owns the flow because the survey at the far end must outlive whichever
 * view began it.
 */
function start(): void {
  const id = effective.value;
  const subject = subjects.value?.find((s) => s.id === id);
  if (subject !== undefined) emit('start', subject);
}

const today = dateLine(new Date()).toUpperCase();
</script>

<template>
  <section class="view" data-testid="view-today">
    <header class="head">
      <div class="head-text">
        <p class="na-kicker date-line">{{ today }}</p>
        <h1 class="na-h1 heading">What are you<br />studying today?</h1>
      </div>
      <div class="head-strip">
        <MockStamp label="planned · phases 4–5">
          <div class="strip">
            <div v-for="s in exampleStatStrip" :key="s.label" class="strip-cell">
              <span class="na-kicker strip-label">{{ s.label.toUpperCase() }}</span>
              <span class="strip-value">{{ s.value }}<span class="strip-unit">{{ s.unit }}</span></span>
            </div>
          </div>
        </MockStamp>
      </div>
    </header>

    <div class="columns">
      <div class="col-main">
        <div class="start-card">
          <p v-if="store.subjects.state.value.status === 'loading'" class="muted">Loading…</p>
          <p v-else-if="store.subjects.state.value.status === 'error'" class="muted">
            {{ store.subjects.state.value.message }}
          </p>
          <template v-else-if="subjects !== null">
            <p v-if="subjects.length === 0" class="muted">
              Create a subject first — Subjects, in the sidebar.
            </p>
            <template v-else>
              <p class="na-kicker card-kicker">START A SESSION</p>
              <div class="start-row">
                <select
                  class="na-field subject-select"
                  data-testid="today-subject"
                  :value="effective ?? undefined"
                  @change="chosenId = ($event.target as HTMLSelectElement).value"
                >
                  <option v-for="s in subjects" :key="s.id" :value="s.id">{{ s.name }}</option>
                </select>
                <button
                  type="button"
                  class="na-btn na-btn--primary"
                  data-testid="today-start"
                  @click="start"
                >
                  Start session…
                </button>
              </div>
              <p class="start-sub">You pick Normal or Focus when you start. Ultra is planned.</p>
            </template>
          </template>
        </div>

        <MockStamp label="planned · schedule">
          <p class="na-kicker card-kicker">UP NEXT</p>
          <p class="upnext-title">{{ exampleUpNext.title }}</p>
          <p class="upnext-meta">{{ exampleUpNext.kicker }} · {{ exampleUpNext.meta }}</p>
          <div v-for="t in exampleTodayRest" :key="t.title" class="rest-row">
            <span class="rest-time">{{ t.time }}</span>
            <span class="rest-title">{{ t.title }}</span>
            <span class="na-kicker rest-code">{{ t.code }}</span>
            <span class="rest-mode">{{ t.mode }}</span>
          </div>
        </MockStamp>
      </div>

      <div class="col-side">
        <MockStamp label="planned · gamification">
          <p class="na-kicker xp-level">LEVEL {{ exampleXp.level }} — {{ exampleXp.levelName.toUpperCase() }}</p>
          <div class="xp-row">
            <span class="xp-total">{{ exampleXp.total }}</span>
            <span class="na-kicker xp-total-label">TOTAL XP</span>
          </div>
          <div class="xp-bar">
            <span class="xp-fill" :style="{ width: `${String(exampleXp.progress * 100)}%` }" />
          </div>
          <p class="xp-line">{{ exampleXp.line }} to Level {{ exampleXp.next }}</p>

          <p class="na-kicker card-kicker earned-head">RECENTLY EARNED</p>
          <div v-for="b in exampleBadges.slice(0, 3)" :key="b.name" class="badge-row">
            <span class="badge-name">{{ b.name }}</span>
            <span class="badge-desc">{{ b.desc }}</span>
          </div>
        </MockStamp>

        <MockStamp label="planned · phase 3">
          <p class="na-kicker card-kicker">HELD BACK WHILE YOU FOCUS</p>
          <div v-for="h in exampleHeldBack" :key="h.kind" class="held-row">
            <span class="held-kind">{{ h.kind }}</span>
            <span class="held-count">{{ h.count }} held</span>
          </div>
        </MockStamp>
      </div>
    </div>
  </section>
</template>

<style scoped>
.view {
  padding: 30px 36px 60px;
  overflow-y: auto;
  height: 100%;
}

.head {
  display: flex;
  align-items: flex-end;
  gap: 22px;
  border-bottom: 2px solid var(--na-ink);
  padding-bottom: 14px;
}

.head-text {
  flex: 1;
}

.date-line {
  margin: 0 0 6px;
  color: var(--na-accent);
}

.heading {
  font-size: 38px;
}

.head-strip {
  max-width: 560px;
}

.strip {
  display: flex;
}

.strip-cell {
  display: flex;
  flex-direction: column;
  padding: 6px 16px;
  border-right: 1px solid var(--na-rule);
}

.strip-cell:last-child {
  border-right: 0;
}

.strip-label {
  font-size: 9px;
  color: var(--na-faint);
}

.strip-value {
  font-size: 22px;
  font-weight: 800;
  line-height: 1.1;
}

.strip-unit {
  font-size: 11px;
  font-weight: 400;
}

.muted {
  font-size: 13px;
  color: var(--na-faint);
}

.columns {
  display: flex;
  align-items: flex-start;
  gap: 22px;
  margin-top: 26px;
}

.col-main {
  flex: 3;
  display: flex;
  flex-direction: column;
  gap: 22px;
  min-width: 0;
}

.col-side {
  flex: 2;
  display: flex;
  flex-direction: column;
  gap: 22px;
  min-width: 0;
}

.start-card {
  border: 2px solid var(--na-ink);
  padding: 22px;
}

.card-kicker {
  margin: 0 0 8px;
  color: var(--na-faint);
}

.start-row {
  display: flex;
  gap: 12px;
  margin-top: 4px;
}

.subject-select {
  flex: 1;
  min-width: 0;
}

.start-sub {
  margin: 10px 0 0;
  font-size: 11.5px;
  color: var(--na-faint-soft);
}

.upnext-title {
  margin: 0;
  font-size: 18px;
  font-weight: 800;
}

.upnext-meta {
  margin: 3px 0 16px;
  font-size: 12px;
  color: var(--na-faint);
}

.rest-row {
  display: flex;
  align-items: center;
  gap: 12px;
  border-top: 1px solid var(--na-rule);
  padding: 9px 0;
}

.rest-time {
  width: 104px;
  font-size: 12px;
  font-weight: 800;
}

.rest-title {
  flex: 1;
  font-size: 13px;
}

.rest-code {
  font-size: 9px;
  color: var(--na-faint-soft);
}

.rest-mode {
  font-size: 11px;
  font-weight: 600;
}

.xp-level {
  margin: 0 0 10px;
  color: var(--na-accent);
}

.xp-row {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
}

.xp-total {
  font-size: 30px;
  font-weight: 800;
  line-height: 1.1;
}

.xp-total-label {
  font-size: 9px;
  color: var(--na-faint);
}

.xp-bar {
  height: 7px;
  margin-top: 10px;
  background: var(--na-wash);
}

.xp-fill {
  display: block;
  height: 100%;
  background: var(--na-accent);
}

.xp-line {
  margin: 6px 0 18px;
  font-size: 11.5px;
  color: var(--na-faint);
}

.earned-head {
  margin-bottom: 8px;
}

.badge-row {
  display: flex;
  flex-direction: column;
  border-top: 1px solid var(--na-rule);
  padding: 8px 0;
}

.badge-name {
  font-size: 12px;
  font-weight: 800;
}

.badge-desc {
  margin-top: 2px;
  font-size: 10.5px;
  color: var(--na-faint);
}

.held-row {
  display: flex;
  align-items: center;
  gap: 10px;
  border-top: 1px solid var(--na-rule);
  padding: 7px 0;
}

.held-kind {
  flex: 1;
  font-size: 12.5px;
}

.held-count {
  font-size: 11px;
  color: var(--na-faint-soft);
}
</style>
