<script setup lang="ts">
import ModalFrame from '../dialogs/ModalFrame.vue';

/**
 * The per-session mode chooser, ported from
 * app-flutter/lib/features/session/presentation/mode_prompt.dart.
 *
 * Ultra renders exactly as designed but is DISABLED: Tier 1 is the v1.0
 * ceiling (masterplan decision 6), and the UI never claims a capability the app
 * lacks. Its description is reproduced verbatim — it was written to describe
 * only what Tier 1 actually does, and a friendlier paraphrase would be the
 * honesty rule failing quietly.
 */

defineProps<{ subjectName: string }>();
const emit = defineEmits<{ choose: [mode: 'plain' | 'focused']; cancel: [] }>();
</script>

<template>
  <div data-testid="mode-prompt">
    <ModalFrame
      kicker="STARTING NOW"
      :title="subjectName"
      hint="How do you want to run it?"
      @dismiss="emit('cancel')"
    >
      <button type="button" class="mode" data-testid="mode-normal" @click="emit('choose', 'plain')">
        <span class="na-marker mark" />
        <span class="mode-text">
          <span class="mode-name">Normal</span>
          <span class="mode-desc">A plain timed session. Pause and end freely.</span>
        </span>
      </button>

      <button type="button" class="mode" data-testid="mode-focus" @click="emit('choose', 'focused')">
        <span class="na-marker mark" />
        <span class="mode-text">
          <span class="mode-name">Focus</span>
          <span class="mode-desc">
            Distraction-reduced session view. The app stays quiet; escapes will be logged once
            Phase 3 lands.
          </span>
        </span>
      </button>

      <button type="button" class="mode is-disabled" data-testid="mode-ultra" disabled>
        <span class="na-marker mark mark--off" />
        <span class="mode-text">
          <span class="mode-head">
            <span class="mode-name">Ultra</span>
            <span class="na-kicker planned">PLANNED</span>
          </span>
          <span class="mode-desc">
            Hard lockdown is a post-1.0 experiment. Tier 1 (fullscreen + friction + logged escapes)
            ships first.
          </span>
        </span>
      </button>

      <template #actions>
        <span class="foot-note">
          Asked every time — the mode is a choice per session, not a setting.
        </span>
        <button type="button" class="na-btn" data-testid="mode-cancel" @click="emit('cancel')">
          Not now
        </button>
      </template>
    </ModalFrame>
  </div>
</template>

<style scoped>
.mode {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  width: 100%;
  border: 0;
  border-top: 1px solid var(--na-rule);
  padding: 15px 0;
  background: none;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.mode:first-child {
  border-top: 0;
}

.mode.is-disabled {
  opacity: 0.45;
  cursor: default;
}

.mark {
  width: 11px;
  height: 11px;
  flex: none;
  margin-top: 5px;
  background: var(--na-accent);
}

.mark--off {
  background: var(--na-faint-soft);
}

.mode-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.mode-head {
  display: flex;
  align-items: center;
  gap: 9px;
}

.mode-name {
  font-size: 17px;
  font-weight: 800;
}

.planned {
  padding: 2px 7px;
  font-size: 9px;
  background: var(--na-stamp);
  color: var(--na-ground);
}

.mode-desc {
  margin-top: 4px;
  font-size: 12.5px;
  color: var(--na-faint);
}

.foot-note {
  flex: 1;
  font-size: 11.5px;
  color: var(--na-faint-soft);
}
</style>
