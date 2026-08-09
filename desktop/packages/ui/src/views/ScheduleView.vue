<script setup lang="ts">
import { exampleScheduleBlocks } from '../example/example-data.js';
import MockStamp from '../shell/MockStamp.vue';

/**
 * Entirely example data: a planned-session entity does not exist yet (spec §9
 * deferred decision U3). The WHOLE view — header included — sits inside one
 * stamp, so nothing here can read as a capability claim; the rendered honesty
 * test in planned.test.ts enforces exactly that.
 */

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
const START_HOUR = 8;
const END_HOUR = 22;
const ROW_HEIGHT = 34;

const HOURS = Array.from({ length: END_HOUR - START_HOUR }, (_, i) => START_HOUR + i);

const blocksFor = (day: number): typeof exampleScheduleBlocks =>
  exampleScheduleBlocks.filter((b) => b.day === day);
</script>

<template>
  <section class="view" data-testid="view-schedule">
    <MockStamp label="planned · schedule entity">
      <header class="head">
        <h1 class="na-h1">Schedule</h1>
        <p class="sub">
          Planned sessions are a future entity — this view is a preview of the proposed UX.
        </p>
      </header>

      <div class="day-heads">
        <span class="gutter" />
        <span v-for="d in DAYS" :key="d" class="na-kicker day-head">{{ d.toUpperCase() }}</span>
      </div>

      <div class="grid" :style="{ height: `${String(HOURS.length * ROW_HEIGHT)}px` }">
        <div class="gutter times">
          <span
            v-for="h in HOURS"
            :key="h"
            class="time"
            :style="{ height: `${String(ROW_HEIGHT)}px` }"
          >
            {{ h }}:00
          </span>
        </div>
        <div v-for="(d, day) in DAYS" :key="d" class="day-col">
          <span
            v-for="h in HOURS"
            :key="h"
            class="slot"
            :style="{ height: `${String(ROW_HEIGHT)}px` }"
          />
          <span
            v-for="b in blocksFor(day)"
            :key="b.title"
            class="block"
            :class="{ 'is-focus': b.mode === 'Focus', 'is-ultra': b.mode === 'Ultra' }"
            :style="{
              top: `${String((b.startH - START_HOUR) * ROW_HEIGHT)}px`,
              height: `${String(b.hours * ROW_HEIGHT - 2)}px`,
            }"
          >
            {{ b.title }}
          </span>
        </div>
      </div>
    </MockStamp>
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

.day-heads {
  display: flex;
  margin-bottom: 8px;
}

.gutter {
  width: 44px;
  flex: none;
}

.day-head {
  flex: 1;
  font-size: 9px;
  color: var(--na-faint);
}

.grid {
  display: flex;
  align-items: flex-start;
}

.times {
  display: flex;
  flex-direction: column;
}

.time {
  display: block;
  padding-right: 8px;
  text-align: right;
  font-size: 9.5px;
  color: var(--na-faint-soft);
}

.day-col {
  position: relative;
  flex: 1;
  display: flex;
  flex-direction: column;
}

.slot {
  display: block;
  border-top: 1px solid var(--na-rule);
  border-left: 1px solid var(--na-rule);
}

.block {
  position: absolute;
  left: 2px;
  right: 2px;
  overflow: hidden;
  padding: 5px;
  background: var(--na-surface);
  font-size: 9.5px;
  font-weight: 800;
  line-height: 1.15;
  color: var(--na-ink);
}

.block.is-focus {
  background: var(--na-accent);
  color: var(--na-ground);
}

.block.is-ultra {
  background: var(--na-ink);
  color: var(--na-ground);
}
</style>
