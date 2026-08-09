<script setup lang="ts">
import { ref } from 'vue';

import { useStore } from '../data/store.js';
import { exampleFocusPrefs, exampleUltraPrefs } from '../example/example-data.js';
import MockStamp from '../shell/MockStamp.vue';

/**
 * Settings, ported from
 * app-flutter/lib/features/settings/presentation/settings_view.dart.
 *
 * Real: the one-button backup, relocated here in the UI-shell slice. Stamped:
 * the cloud-account card, export/delete-all, the focus prefs and the Ultra
 * config — whose Tier-1 paragraph is reproduced verbatim; it was reviewed for
 * accuracy and is the honest description of what ships first.
 */

const store = useStore();

/** null = no backup attempted yet this visit. */
const backupStatus = ref<string | null>(null);

async function backup(): Promise<void> {
  backupStatus.value = null;
  const path = await store.backupDatabase();
  // `undefined` means the write failed — the store already raised the notice,
  // and claiming anything here would double-report. `null` means the user
  // cancelled the dialog, which deserves its own honest line.
  if (path === null) backupStatus.value = 'Backup cancelled.';
  else if (path !== undefined) backupStatus.value = `Backed up to ${path}`;
}
</script>

<template>
  <section class="view" data-testid="view-settings">
    <header class="head">
      <h1 class="na-h1">Settings</h1>
      <p class="sub">Storage, data, and what focus enforcement will become.</p>
    </header>

    <div class="section">
      <p class="na-kicker section-title">STORAGE</p>
      <div class="section-body storage-cards">
        <div class="vault-card">
          <p class="card-title">Local vault — active</p>
          <p class="card-desc">
            Everything stays on this machine. Offline-first is the design, not a fallback. Use
            backups.
          </p>
        </div>
        <div class="cloud-card">
          <MockStamp label="post-1.0">
            <div class="cloud-body">
              <p class="card-title">Cloud account</p>
              <p class="card-desc">
                Sync across machines. Decided post-1.0 from actual need (masterplan D4) — never on
                the critical path.
              </p>
            </div>
          </MockStamp>
        </div>
      </div>
    </div>

    <div class="section">
      <p class="na-kicker section-title">DATA</p>
      <div class="section-body">
        <div>
          <button type="button" class="na-btn na-btn--primary" data-testid="backup" @click="backup">
            Back up database…
          </button>
        </div>
        <p v-if="backupStatus !== null" class="backup-status" data-testid="backup-status">
          {{ backupStatus }}
        </p>
        <div class="stamped-gap">
          <MockStamp label="planned · phase 8">
            <div class="data-actions">
              <button type="button" class="na-btn" disabled>Export all data (.json)</button>
              <button type="button" class="na-btn" disabled>Delete all data</button>
            </div>
          </MockStamp>
        </div>
      </div>
    </div>

    <div class="section">
      <p class="na-kicker section-title">FOCUS MODE</p>
      <div class="section-body">
        <MockStamp label="planned · phase 3">
          <div v-for="p in exampleFocusPrefs" :key="p.name" class="pref-row">
            <span class="pref-text">
              <span class="pref-name">{{ p.name }}</span>
              <span class="pref-desc">{{ p.desc }}</span>
            </span>
            <span class="toggle" :class="{ 'is-on': p.on }"><span class="knob" /></span>
          </div>
        </MockStamp>
      </div>
    </div>

    <div class="section">
      <p class="na-kicker section-title">ULTRA FOCUS</p>
      <div class="section-body">
        <MockStamp label="planned · post-1.0">
          <div class="tier-note">
            What ships first is Tier 1: fullscreen sessions, exit friction, and every escape
            logged. Hard lockdown (input blocking) is a post-1.0 experiment, gated on evidence
            from the interruption log.
          </div>
          <div v-for="p in exampleUltraPrefs" :key="p.name" class="pref-row">
            <span class="pref-text">
              <span class="pref-name">{{ p.name }}</span>
              <span class="pref-desc">{{ p.desc }}</span>
            </span>
            <span class="toggle" :class="{ 'is-on': p.on }"><span class="knob" /></span>
          </div>
        </MockStamp>
      </div>
    </div>
  </section>
</template>

<style scoped>
.view {
  padding: 30px 36px 70px;
  overflow-y: auto;
  height: 100%;
}

.head {
  border-bottom: 2px solid var(--na-ink);
  padding-bottom: 14px;
  margin-bottom: 26px;
}

.sub {
  margin: 4px 0 0;
  font-size: 13px;
  color: var(--na-faint);
}

.section {
  display: flex;
  align-items: flex-start;
  margin-bottom: 28px;
}

.section-title {
  width: 170px;
  flex: none;
  margin: 0;
  color: var(--na-faint);
}

.section-body {
  flex: 1;
  min-width: 0;
}

.storage-cards {
  display: flex;
  align-items: flex-start;
  gap: 14px;
}

.vault-card {
  flex: 1;
  border: 2px solid var(--na-ink);
  padding: 16px;
}

.cloud-card {
  flex: 1;
}

.cloud-body {
  opacity: 0.55;
}

.card-title {
  margin: 0;
  font-size: 15px;
  font-weight: 800;
}

.card-desc {
  margin: 6px 0 0;
  font-size: 12.5px;
  color: var(--na-faint);
}

.backup-status {
  margin: 12px 0 0;
  font-size: 12.5px;
  color: var(--na-faint-strong);
}

.stamped-gap {
  margin-top: 12px;
}

.data-actions {
  display: flex;
  gap: 10px;
}

.pref-row {
  display: flex;
  align-items: center;
  gap: 14px;
  border-top: 1px solid var(--na-rule);
  padding: 10px 0;
}

.pref-text {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.pref-name {
  font-size: 13.5px;
  font-weight: 600;
}

.pref-desc {
  font-size: 11.5px;
  color: var(--na-faint);
}

.toggle {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  width: 34px;
  height: 18px;
  flex: none;
  padding: 2px;
  background: var(--na-faint-soft);
}

.toggle.is-on {
  justify-content: flex-end;
  background: var(--na-accent);
}

.knob {
  width: 14px;
  height: 14px;
  background: var(--na-ground);
}

.tier-note {
  border: 2px solid var(--na-accent);
  padding: 14px;
  margin-bottom: 10px;
  font-size: 12.5px;
  color: var(--na-accent-700);
}
</style>
