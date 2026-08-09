<script setup lang="ts">
import { exampleBadges, exampleGoals, exampleMilestones } from '../example/example-data.js';
import MockStamp from '../shell/MockStamp.vue';

/**
 * Entirely example data until Phase 6 (goals & routines) and the gamification
 * decision (spec §9, U1). One stamp wraps the whole view — the Dart original
 * used two, but the rendered honesty test requires everything, header
 * included, inside a single stamp so no fragment escapes as a claim.
 */
</script>

<template>
  <section class="view" data-testid="view-goals">
    <MockStamp label="planned · phase 6">
      <header class="head">
        <h1 class="na-h1">Goals</h1>
        <p class="sub">Goals and routines land in Phase 6.</p>
      </header>

      <div class="columns">
        <div class="col-main">
          <p class="na-kicker section-kicker">WEEKLY TARGETS</p>
          <div v-for="g in exampleGoals" :key="g.name" class="goal-row">
            <div class="goal-line">
              <span class="goal-name">{{ g.name }}</span>
              <span class="goal-hours">{{ g.line }}</span>
              <span class="na-kicker goal-state" :class="{ 'is-behind': g.state === 'Behind' }">
                {{ g.state.toUpperCase() }}
              </span>
            </div>
            <div class="goal-bar">
              <span
                class="goal-fill"
                :style="{ width: `${String(Math.min(1, g.progress) * 100)}%` }"
              />
            </div>
          </div>

          <p class="na-kicker section-kicker milestones-head">MILESTONES</p>
          <div v-for="m in exampleMilestones" :key="m.name" class="milestone-row">
            <span class="milestone-mark">{{ m.mark }}</span>
            <span class="milestone-text">
              <span class="milestone-name">{{ m.name }}</span>
              <span class="milestone-desc">{{ m.desc }}</span>
            </span>
            <span class="milestone-due">{{ m.due }}</span>
          </div>
        </div>

        <div class="col-side">
          <p class="na-kicker section-kicker">BADGES</p>
          <div v-for="b in exampleBadges" :key="b.name" class="badge-row">
            <span class="badge-name">{{ b.name }}</span>
            <span class="badge-desc">{{ b.desc }}</span>
          </div>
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

.columns {
  display: flex;
  align-items: flex-start;
  gap: 22px;
}

.col-main {
  flex: 3;
  min-width: 0;
}

.col-side {
  flex: 2;
  min-width: 0;
}

.section-kicker {
  margin: 0 0 6px;
  color: var(--na-faint);
}

.goal-row {
  border-top: 1px solid var(--na-rule);
  padding: 11px 0;
}

.goal-line {
  display: flex;
  align-items: center;
  gap: 12px;
}

.goal-name {
  flex: 1;
  font-size: 13.5px;
  font-weight: 600;
}

.goal-hours {
  font-size: 13px;
  font-weight: 800;
}

.goal-state {
  padding: 2px 7px;
  font-size: 8.5px;
  background: var(--na-surface);
  color: var(--na-ink);
}

.goal-state.is-behind {
  background: var(--na-accent);
  color: var(--na-ground);
}

.goal-bar {
  height: 7px;
  margin-top: 7px;
  background: var(--na-wash);
}

.goal-fill {
  display: block;
  height: 100%;
  background: var(--na-accent);
}

.milestones-head {
  margin-top: 22px;
}

.milestone-row {
  display: flex;
  align-items: center;
  gap: 14px;
  border-top: 1px solid var(--na-rule);
  padding: 10px 0;
}

.milestone-mark {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  flex: none;
  border: 1px solid var(--na-ink);
  font-size: 12px;
  font-weight: 800;
}

.milestone-text {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.milestone-name {
  font-size: 13.5px;
  font-weight: 600;
}

.milestone-desc {
  font-size: 11.5px;
  color: var(--na-faint);
}

.milestone-due {
  font-size: 12px;
  color: var(--na-faint);
}

.badge-row {
  display: flex;
  flex-direction: column;
  border-top: 1px solid var(--na-rule);
  padding: 9px 0;
}

.badge-name {
  font-size: 12.5px;
  font-weight: 800;
}

.badge-desc {
  margin-top: 3px;
  font-size: 10.5px;
  color: var(--na-faint);
}
</style>
