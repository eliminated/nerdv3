<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch, type Component } from 'vue';

import type { SubjectRow } from '@nerdyapp/core';

import { useStore } from '../data/store.js';
import ExitPrompt from '../session/ExitPrompt.vue';
import FocusBar from '../session/FocusBar.vue';
import ModePrompt from '../session/ModePrompt.vue';
import ReturnPrompt from '../session/ReturnPrompt.vue';
import SurveyDialog, { type SurveyResult } from '../session/SurveyDialog.vue';
import MockStamp from './MockStamp.vue';
import GoalsView from '../views/GoalsView.vue';
import LibraryView from '../views/LibraryView.vue';
import ScheduleView from '../views/ScheduleView.vue';
import SettingsView from '../views/SettingsView.vue';
import StatsView from '../views/StatsView.vue';
import SubjectsView from '../views/SubjectsView.vue';
import TodayView from '../views/TodayView.vue';

/**
 * The sidebar shell, ported from app-flutter/lib/core/shell/app_shell.dart.
 *
 * Navigation is an index into a list, exactly as the Dart `ShellNav` notifier
 * was — no router. A router would buy deep links this app has no use for, and
 * would put a second source of truth beside the store.
 */

const store = useStore();

interface Destination {
  slug: string;
  label: string;
  view: Component;
  /** Views that are entirely placeholder content — the sidebar shows a dot. */
  planned?: boolean;
}

const DESTINATIONS: readonly Destination[] = [
  { slug: 'today', label: 'Today', view: TodayView },
  { slug: 'schedule', label: 'Schedule', view: ScheduleView, planned: true },
  { slug: 'subjects', label: 'Subjects', view: SubjectsView },
  { slug: 'goals', label: 'Goals', view: GoalsView, planned: true },
  { slug: 'stats', label: 'Stats & Streaks', view: StatsView },
  { slug: 'library', label: 'Library', view: LibraryView, planned: true },
  // Settings is pinned to the bottom rather than listed with the rest, the
  // same shape the Dart shell used (index === destinations.length).
  { slug: 'settings', label: 'Settings', view: SettingsView },
];

const MAIN = DESTINATIONS.slice(0, -1);
const SETTINGS = DESTINATIONS[DESTINATIONS.length - 1]!;

const active = ref(0);
/**
 * Not persisted. Deferred decision C2: it is one localStorage line, but it
 * would be the first UI preference this app stores, and where preferences live
 * is a Phase 9 question.
 */
const expanded = ref(true);

const current = computed(() => DESTINATIONS[active.value] ?? DESTINATIONS[0]!);

/**
 * The shell owns the ensure: FocusBar only renders once the resource is ready
 * and non-null, so something outside the overlay has to ask the question. This
 * is also what restores a live session into view after an app restart.
 */
onMounted(() => {
  void store.activeSession.ensure();
});

/**
 * The doorbell (decision C1's one door, P32A; second consumer P32B). Main rings
 * it when it has done something the renderer needs to react to: a window close
 * it intercepted, or an escape it has just written.
 *
 * This handler is the UI half only. The read state that a main-process write
 * makes stale is invalidated by the STORE, on its own subscription, so
 * freshness does not depend on this component being mounted.
 *
 * Unsubscribed on unmount. A gateway without pushes (the fixture build, every
 * component test that mounts without a preload) returns a no-op unsubscribe
 * and simply never rings.
 */
let unsubscribe: (() => void) | null = null;
onMounted(() => {
  unsubscribe = store.onSessionEvent((e) => {
    if (e.kind === 'exit_attempt') pendingExit.value = true;
    // Decision F2: the prompt greets a switch-away, not an unlock — coming back
    // from a locked screen is already a deliberate act, whereas the reflexive
    // alt-tab is the thing this prompt exists to interrupt. Both kinds are
    // logged either way; only one is worth a dialog.
    if (e.kind === 'app_switch') pendingReturn.value = true;
  });
});
onUnmounted(() => {
  unsubscribe?.();
  unsubscribe = null;
});

const inSession = computed(
  () =>
    store.activeSession.state.value.status === 'ready' &&
    store.activeSession.state.value.value !== null,
);

/**
 * THE SESSION FLOW LIVES HERE, not in a view.
 *
 * Both Today and Subjects start sessions, and the survey has to outlive
 * whichever one did — and outlive FocusBar, which unmounts the moment the
 * session ends. The shell is the only thing that spans all of that.
 */
const pendingSubject = ref<{ id: string; name: string } | null>(null);
const surveyFor = ref<string | null>(null);
/** The exit prompt is up, waiting on the user's answer. */
const pendingExit = ref(false);
/**
 * A switch-away has been logged and the user is back. Acknowledge-only: the row
 * already exists, so there is nothing to answer and nothing to write.
 */
const pendingReturn = ref(false);
/**
 * The user chose to leave, and the survey has not finished yet.
 *
 * It has to outlive the survey: the session ends, the survey runs, and only
 * when that resolves may the window actually close. Closing first would cost
 * the user the rating they were about to give — the failure the whole
 * survey-before-close ordering exists to prevent.
 */
const exitApproved = ref(false);

/** The live snapshot, or null. The prompt owns its own clock from this (E2). */
const liveSnapshot = computed(() => {
  const state = store.activeSession.state.value;
  return state.status === 'ready' ? state.value : null;
});

/**
 * A prompt cannot outlive the session it is about.
 *
 * Without this the dialog stayed up after the session ended by any other
 * route, and answering it wrote NO row — a prompt shown and answered with
 * nothing recorded, which is precisely the E5 violation the exit flow exists
 * to prevent. Leaving from that stale prompt did nothing at all: main had no
 * pending prompt to resolve and no session to end.
 */
watch(liveSnapshot, (snapshot) => {
  if (snapshot === null) {
    pendingExit.value = false;
    // Same rule for the return prompt, which is reachable the same way: the
    // E4 flush writes an app_switch row when a session ends while the user is
    // away, and its doorbell can land after the session is already gone.
    pendingReturn.value = false;
  }
});

async function keepStudying(): Promise<void> {
  // Closed BEFORE the await: the prompt is answered, and a second activation
  // must not find it still open.
  pendingExit.value = false;
  await store.resolveExitAttempt(true);
}

async function leaveSession(): Promise<void> {
  pendingExit.value = false;
  exitApproved.value = true;
  await store.resolveExitAttempt(false);
  // The ordinary end, survey and all. `completeExit` waits for it.
  await endSession();
}

/**
 * Called when the survey has closed, whichever way it closed.
 *
 * Skipping is still finishing: a user who declines to rate has answered, and
 * the window they asked to close must close. The approval is cleared first so
 * a later ordinary survey cannot close the window behind them.
 */
async function afterSurveyClosed(): Promise<void> {
  if (!exitApproved.value) return;
  exitApproved.value = false;
  await store.completeExit();
}

/** A view asked to start a session; the mode is asked before anything is written. */
function requestStart(subject: SubjectRow): void {
  pendingSubject.value = { id: subject.id, name: subject.name };
}

async function chooseMode(mode: 'plain' | 'focused'): Promise<void> {
  // Captured and cleared BEFORE the await, so a second choose cannot land on a
  // subject the shell has already moved past.
  const subject = pendingSubject.value;
  pendingSubject.value = null;
  if (subject === null) return;
  await store.startSession(subject.id, mode);
}

async function endSession(): Promise<void> {
  // CAPTURED BEFORE THE END, because ending clears the controller's session and
  // the survey must attach to THIS session — not to whatever history calls
  // newest, which after a crash-recovered decoy is a different row entirely.
  const state = store.activeSession.state.value;
  const sessionId = state.status === 'ready' ? (state.value?.id ?? null) : null;
  await store.endSession();
  if (sessionId !== null) surveyFor.value = sessionId;
}

async function submitSurvey(
  result: SurveyResult,
  settle: (wrote: boolean) => void,
): Promise<void> {
  const sessionId = surveyFor.value;
  if (sessionId === null) {
    settle(false);
    return;
  }
  const wrote = await store.saveSurvey({ sessionId, ...result });
  // Closed only on success: a refusal must leave the dialog up with the notice
  // showing, or the user walks away believing a rating was kept that was not.
  if (wrote) surveyFor.value = null;
  // ALWAYS settled, on both paths: the dialog holds its double-click latch
  // until this call, and a refusal that never settled left it unclosable.
  settle(wrote);
  // Only a survey that actually closed releases a pending exit — a refused
  // write leaves the dialog up, and the window must wait with it.
  if (wrote) await afterSurveyClosed();
}

/**
 * Skip writes NOTHING — by design, no row.
 *
 * A skipped survey means the day does not qualify (masterplan decision 5), and
 * a neutral-3.0 sentinel row is exactly what that decision refuses.
 */
function skipSurvey(): void {
  surveyFor.value = null;
  void afterSurveyClosed();
}
</script>

<template>
  <div class="shell">
    <div class="body">
      <nav class="sidebar" :style="{ width: expanded ? '210px' : '56px' }">
        <button
          type="button"
          class="brand"
          data-testid="sidebar-toggle"
          :title="expanded ? 'Collapse' : 'Expand'"
          @click="expanded = !expanded"
        >
          <span class="na-marker brand-mark" />
          <span v-if="expanded" class="na-kicker brand-word">NERDYAPP</span>
        </button>

        <button
          v-for="(d, i) in MAIN"
          :key="d.slug"
          type="button"
          class="nav-row"
          :class="{ 'is-active': active === i }"
          :data-testid="`nav-${d.slug}`"
          @click="active = i"
        >
          <span class="nav-icon" :class="{ 'is-active': active === i }" />
          <span v-if="d.planned" class="nav-dot" />
          <span v-if="expanded" class="nav-label">{{ d.label }}</span>
        </button>

        <div class="spacer" />

        <button
          type="button"
          class="nav-row"
          :class="{ 'is-active': active === DESTINATIONS.length - 1 }"
          :data-testid="`nav-${SETTINGS.slug}`"
          @click="active = DESTINATIONS.length - 1"
        >
          <span class="nav-icon" :class="{ 'is-active': active === DESTINATIONS.length - 1 }" />
          <span v-if="expanded" class="nav-label">{{ SETTINGS.label }}</span>
        </button>
      </nav>

      <main class="content">
        <!--
          The notice bar is the SnackBar's replacement. A rejected write must
          never be silent: the Flutter build lost a rating exactly that way, and
          every mutation in the store routes its failure here.
        -->
        <div v-if="store.notice.value !== null" class="notice" data-testid="notice">
          <span class="notice-text">{{ store.notice.value.message }}</span>
          <button
            type="button"
            class="na-btn na-btn--ghost notice-dismiss"
            data-testid="notice-dismiss"
            @click="store.dismissNotice()"
          >
            Dismiss
          </button>
        </div>
        <component :is="current.view" @start="requestStart" />
      </main>
    </div>

    <FocusBar v-if="inSession" @end="endSession" />

    <ModePrompt
      v-if="pendingSubject !== null"
      :subject-name="pendingSubject.name"
      @choose="chooseMode"
      @cancel="pendingSubject = null"
    />

    <SurveyDialog v-if="surveyFor !== null" @save="submitSurvey" @skip="skipSurvey" />

    <ExitPrompt
      v-if="pendingExit && liveSnapshot !== null"
      :snapshot="liveSnapshot"
      @stay="keepStudying"
      @leave="leaveSession"
    />

    <!--
      Last, and suppressed while anything else is up. The exit prompt and the
      survey are DECISIONS; this is an acknowledgement, and two dialogs sharing
      z-index 200 would let the user answer the wrong one. Reachable: the exit
      prompt is on screen, the user switches away and comes back. Nothing is
      lost by waiting — the row is already written, and the flag survives until
      the decision in front of it is answered.
    -->
    <ReturnPrompt
      v-if="pendingReturn && !pendingExit && surveyFor === null && liveSnapshot !== null"
      :snapshot="liveSnapshot"
      @dismiss="pendingReturn = false"
    />

    <footer class="status">
      <span class="status-left">Local vault · offline</span>
      <span class="status-mock">
        <MockStamp label="mock · gamification">
          <span>23-day streak · 48,210 XP</span>
        </MockStamp>
      </span>
      <span class="status-version">v0.1.0</span>
    </footer>
  </div>
</template>

<style scoped>
.shell {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.body {
  display: flex;
  flex: 1;
  min-height: 0;
}

.sidebar {
  display: flex;
  flex-direction: column;
  flex: none;
  border-right: 2px solid var(--na-ink);
  padding-block: 10px;
  overflow: hidden;
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 14px;
  margin-bottom: 10px;
  border: 0;
  background: none;
  cursor: pointer;
  text-align: left;
}

.brand-mark {
  width: 13px;
  height: 13px;
  background: var(--na-accent);
}

.brand-word {
  font-size: 11px;
  color: var(--na-ink);
  white-space: nowrap;
}

.nav-row {
  display: flex;
  align-items: center;
  gap: 13px;
  width: 100%;
  padding: 10px 14px;
  border: 0;
  border-left: 3px solid transparent;
  background: none;
  cursor: pointer;
  font: inherit;
  text-align: left;
}

.nav-row.is-active {
  border-left-color: var(--na-accent);
  background: var(--na-accent-wash);
}

.nav-icon {
  width: 11px;
  height: 11px;
  flex: none;
  border: 1.5px solid var(--na-ink);
}

.nav-icon.is-active {
  background: var(--na-accent);
  border-color: var(--na-accent);
}

.nav-dot {
  width: 5px;
  height: 5px;
  flex: none;
  margin-left: -9px;
  align-self: flex-end;
  margin-bottom: 3px;
  background: var(--na-faint-soft);
}

.nav-label {
  font-size: 13.5px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.spacer {
  flex: 1;
}

.content {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.notice {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 36px;
  background: var(--na-accent);
  color: var(--na-ground);
  font-size: 12.5px;
}

.notice-text {
  flex: 1;
}

.notice-dismiss {
  color: var(--na-ground);
  font-size: 12px;
}

.status {
  display: flex;
  align-items: center;
  gap: 18px;
  flex: none;
  min-height: 26px;
  border-top: 2px solid var(--na-ink);
  padding: 0 14px;
  font-size: 11px;
}

.status-left {
  color: var(--na-faint);
}

.status-mock {
  margin-left: auto;
  max-width: 320px;
  font-size: 11px;
  color: var(--na-faint-soft);
}

.status-version {
  letter-spacing: 0.6px;
  color: var(--na-faint);
}
</style>
