<script setup lang="ts">
import { onMounted, ref } from 'vue';

import type { SubjectRow } from '@nerdyapp/core';

import type { SubjectDraft } from '../data/gateway.js';
import { useStore } from '../data/store.js';
import { exampleExtraFor } from '../example/example-data.js';
import ConfirmDialog from '../dialogs/ConfirmDialog.vue';
import SubjectDialog from '../dialogs/SubjectDialog.vue';
import MockStamp from '../shell/MockStamp.vue';

/**
 * Subjects, ported from
 * app-flutter/lib/features/subjects/presentation/subjects_view.dart.
 *
 * Real: the card grid, full CRUD, and the archived table with a working
 * Restore. Stamped: the per-subject level, weekly-target bar and topic chips,
 * which need Phases 4–5.
 */

const store = useStore();
const emit = defineEmits<{ start: [subject: SubjectRow] }>();

/** null = closed; `{ existing: null }` = creating; `{ existing: row }` = editing. */
const editing = ref<{ existing: SubjectRow | null } | null>(null);
const deleting = ref<SubjectRow | null>(null);
/** Which card's menu is open. Only ever one. */
const menuFor = ref<string | null>(null);

onMounted(() => {
  void store.subjects.ensure();
  void store.archivedSubjects.ensure();
});

async function submitDraft(draft: SubjectDraft): Promise<void> {
  // Captured and closed BEFORE the await: leaving the dialog mounted across the
  // write is a window in which a second submit can arrive against a target the
  // component has already moved past.
  const target = editing.value?.existing ?? null;
  editing.value = null;
  if (target === null) await store.createSubject(draft);
  else await store.updateSubject(target.id, draft);
}

async function confirmDelete(): Promise<void> {
  const target = deleting.value;
  deleting.value = null;
  if (target !== null) await store.deleteSubject(target.id);
}

function openMenu(id: string): void {
  menuFor.value = menuFor.value === id ? null : id;
}

async function archive(subject: SubjectRow): Promise<void> {
  menuFor.value = null;
  await store.setSubjectArchived(subject.id, true);
}
</script>

<template>
  <section class="view" data-testid="view-subjects">
    <header class="head">
      <div class="head-text">
        <h1 class="na-h1">Subjects</h1>
        <p class="sub">Each subject keeps its history even when archived.</p>
      </div>
      <button
        type="button"
        class="na-btn na-btn--primary"
        data-testid="new-subject"
        @click="editing = { existing: null }"
      >
        New subject
      </button>
    </header>

    <p v-if="store.subjects.state.value.status === 'loading'" class="muted">Loading…</p>
    <p v-else-if="store.subjects.state.value.status === 'error'" class="muted">
      {{ store.subjects.state.value.message }}
      <button type="button" class="na-btn na-btn--ghost" @click="store.subjects.reload()">
        Retry
      </button>
    </p>

    <div v-else-if="store.subjects.state.value.status === 'ready'" class="grid">
      <article
        v-for="(s, i) in store.subjects.state.value.value"
        :key="s.id"
        class="card"
        data-testid="subject-card"
      >
        <div class="card-head">
          <span
            class="na-marker"
            :style="{ background: s.color ?? 'var(--na-faint-soft)' }"
            :data-testid="s.color === null ? 'swatch-none' : `card-swatch-${s.color}`"
          />
          <div class="card-title">
            <h2 class="na-h2">{{ s.name }}</h2>
            <p v-if="s.source !== 'self'" class="source">
              {{ s.sourceName === null ? s.source : `${s.source} · ${s.sourceName}` }}
            </p>
          </div>
          <div class="menu-wrap">
            <button
              type="button"
              class="na-btn na-btn--ghost menu-btn"
              data-testid="subject-menu"
              :aria-expanded="menuFor === s.id"
              @click="openMenu(s.id)"
            >
              ⋮
            </button>
            <div v-if="menuFor === s.id" class="menu">
              <button
                type="button"
                class="menu-item"
                data-testid="subject-edit"
                @click="
                  menuFor = null;
                  editing = { existing: s };
                "
              >
                Edit
              </button>
              <button
                type="button"
                class="menu-item"
                data-testid="subject-archive"
                @click="archive(s)"
              >
                Archive
              </button>
              <button
                type="button"
                class="menu-item"
                data-testid="subject-delete"
                @click="
                  menuFor = null;
                  deleting = s;
                "
              >
                Delete
              </button>
            </div>
          </div>
        </div>

        <MockStamp label="planned · phases 4–5">
          <div class="chips">
            <span class="chip chip--outline na-kicker">{{ exampleExtraFor(i).level }}</span>
            <span v-for="t in exampleExtraFor(i).topics" :key="t" class="chip">{{ t }}</span>
          </div>
          <div class="week">
            <span class="na-kicker week-label">This week</span>
            <span class="week-value">{{ exampleExtraFor(i).hoursLine }}</span>
          </div>
          <div class="bar">
            <span
              class="bar-fill"
              :style="{ width: `${String(Math.min(1, exampleExtraFor(i).weekProgress) * 100)}%` }"
            />
          </div>
        </MockStamp>

        <button
          type="button"
          class="na-btn na-btn--primary start"
          data-testid="start-session"
          @click="emit('start', s)"
        >
          Start session…
        </button>
      </article>

      <button
        type="button"
        class="card card-add"
        data-testid="add-subject-cell"
        @click="editing = { existing: null }"
      >
        <span class="add-plus">+</span>
        <span class="na-h2">Add a subject</span>
        <span class="sub">Name, colour, source</span>
      </button>
    </div>

    <h2 class="na-kicker archived-head">Archived</h2>
    <template v-if="store.archivedSubjects.state.value.status === 'ready'">
      <p v-if="store.archivedSubjects.state.value.value.length === 0" class="muted">
        Nothing archived.
      </p>
      <div
        v-for="s in store.archivedSubjects.state.value.value"
        :key="s.id"
        class="archived-row"
        data-testid="archived-row"
      >
        <span class="na-marker" :style="{ background: s.color ?? 'var(--na-faint-soft)' }" />
        <span class="archived-name">{{ s.name }}</span>
        <button
          type="button"
          class="na-btn na-btn--ghost"
          data-testid="restore"
          @click="store.setSubjectArchived(s.id, false)"
        >
          Restore
        </button>
      </div>
    </template>

    <SubjectDialog
      v-if="editing !== null"
      :existing="editing.existing"
      @submit="submitDraft"
      @cancel="editing = null"
    />

    <ConfirmDialog
      v-if="deleting !== null"
      :title="`Delete ${deleting.name}?`"
      body="The subject leaves your lists. Past sessions keep its name."
      confirm-label="Delete"
      @confirm="confirmDelete"
      @cancel="deleting = null"
    />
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
  gap: 18px;
  border-bottom: 2px solid var(--na-ink);
  padding-bottom: 14px;
  margin-bottom: 22px;
}

.head-text {
  flex: 1;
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

/*
  1px gaps over a rule-coloured ground, so the grid reads as hairlines rather
  than as floating cards — the Dart grid used crossAxisSpacing: 1 for this.
*/
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(340px, 100%), 1fr));
  gap: 1px;
  background: var(--na-rule);
  border: 1px solid var(--na-rule);
}

.card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-height: 280px;
  padding: 16px 14px 14px 18px;
  background: var(--na-ground);
}

.card-head {
  display: flex;
  align-items: flex-start;
  gap: 11px;
}

.card-title {
  flex: 1;
  min-width: 0;
}

.source {
  margin: 2px 0 0;
  font-size: 11.5px;
  color: var(--na-faint);
}

.menu-wrap {
  position: relative;
}

.menu-btn {
  font-size: 18px;
  line-height: 1;
}

.menu {
  position: absolute;
  right: 0;
  top: 100%;
  z-index: 10;
  display: flex;
  flex-direction: column;
  min-width: 120px;
  background: var(--na-ground);
  border: 1.5px solid var(--na-ink);
}

.menu-item {
  padding: 7px 12px;
  border: 0;
  background: none;
  font: inherit;
  font-size: 13px;
  text-align: left;
  cursor: pointer;
}

.menu-item:hover {
  background: var(--na-accent-wash);
}

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.chip {
  padding: 2px 7px;
  background: var(--na-surface);
  font-size: 10.5px;
}

.chip--outline {
  background: none;
  border: 1px solid var(--na-ink);
  font-size: 9px;
}

.week {
  display: flex;
  gap: 8px;
  margin-top: 10px;
}

.week-label {
  flex: 1;
  color: var(--na-faint);
  font-size: 9px;
}

.week-value {
  font-size: 11px;
  font-weight: 600;
}

.bar {
  height: 6px;
  margin-top: 5px;
  background: var(--na-wash);
}

.bar-fill {
  display: block;
  height: 100%;
  background: var(--na-accent);
}

.start {
  margin-top: auto;
  align-self: flex-start;
}

.card-add {
  align-items: flex-start;
  justify-content: center;
  border: 0;
  cursor: pointer;
  font: inherit;
  text-align: left;
  color: var(--na-faint);
}

.add-plus {
  font-size: 22px;
  line-height: 1;
}

.archived-head {
  margin: 34px 0 10px;
  color: var(--na-faint);
}

.archived-row {
  display: flex;
  align-items: center;
  gap: 12px;
  border-top: 1px solid var(--na-rule);
  padding: 9px 0;
}

.archived-name {
  flex: 1;
  font-size: 13.5px;
  font-weight: 600;
}
</style>
