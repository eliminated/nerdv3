<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';

/**
 * The Modernist dialog shell: a scrim, a bordered panel, a 2px-ruled header.
 *
 * Not a native `<dialog>`: the design draws its own chrome, and `showModal()`
 * brings focus behaviour and a `::backdrop` that would have to be fought rather
 * than used. What a native dialog gives for free — focus containment and Escape
 * — is provided here explicitly, so it is visible and testable.
 *
 * Rendered in place rather than teleported. The dialogs in this app are always
 * mounted by the view or shell that owns the interaction, so there is no
 * stacking context to escape, and staying in the tree keeps the component's own
 * events observable to a document-level listener without a portal in between.
 */
/**
 * `withDefaults` is LOAD-BEARING, not tidiness.
 *
 * Vue casts an ABSENT Boolean prop to `false`, never `undefined`. Without an
 * explicit default, `dismissible` was therefore always `false` when omitted,
 * `props.dismissible !== false` was permanently false, and **Escape dismissed
 * nothing** — for every dialog that relied on this frame rather than handling
 * the key itself. That shipped in P31C and went unnoticed because the one
 * dialog with an Escape test (the survey) brings its own handler and passes
 * `:dismissible="false"` explicitly. Found while wiring the exit prompt, whose
 * Escape must keep the session.
 */
const props = withDefaults(
  defineProps<{
    kicker: string;
    title: string;
    /** Optional line under the title, in faint ink. */
    hint?: string;
    /** Escape closes by default; set false where dismissal must be deliberate. */
    dismissible?: boolean;
  }>(),
  { hint: undefined, dismissible: true },
);

const emit = defineEmits<{ dismiss: [] }>();

const panel = ref<HTMLElement | null>(null);

function onKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape' && props.dismissible !== false) {
    e.preventDefault();
    emit('dismiss');
  }
}

onMounted(() => {
  document.addEventListener('keydown', onKeydown);
  panel.value?.focus();
});
onUnmounted(() => {
  document.removeEventListener('keydown', onKeydown);
});
</script>

<template>
  <div class="scrim">
    <div ref="panel" class="panel" role="dialog" aria-modal="true" tabindex="-1">
      <header class="head">
        <p class="na-kicker kicker">{{ kicker }}</p>
        <h2 class="na-h2 title">{{ title }}</h2>
        <p v-if="hint" class="hint">{{ hint }}</p>
      </header>
      <hr class="na-rule-2" />
      <div class="body"><slot /></div>
      <hr class="na-rule-2" />
      <footer class="foot"><slot name="actions" /></footer>
    </div>
  </div>
</template>

<style scoped>
/*
 * THE LAYERING CONTRACT: shell 0 · session overlay 100 · dialogs 200.
 *
 * A modal is topmost by definition — it is the thing the user must answer.
 * At z-index 50 this sat BELOW FocusBar's session overlay (100), so the exit
 * prompt, the only dialog ever raised while a session is live, rendered
 * completely invisible: present in the DOM, queryable by every test, and
 * painted underneath. Closing the window would have looked like the app
 * hanging.
 *
 * No DOM assertion can see that. It was caught by the smoke's pixel check
 * reading an undimmed 243 where the scrim should have washed the ground to
 * ~154 — the second real defect that check has found, and the reason it
 * exists.
 */
.scrim {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: color-mix(in srgb, var(--na-ink) 42%, transparent);
  z-index: 200;
}

.panel {
  width: min(560px, calc(100vw - 48px));
  max-height: calc(100vh - 64px);
  display: flex;
  flex-direction: column;
  background: var(--na-ground);
  border: 2px solid var(--na-ink);
  outline: none;
}

.head {
  padding: 18px 22px 14px;
}

.kicker {
  margin: 0;
  color: var(--na-accent);
}

.title {
  margin: 5px 0 0;
  font-size: 22px;
}

.hint {
  margin: 4px 0 0;
  font-size: 12.5px;
  color: var(--na-faint);
}

.body {
  padding: 18px 22px 6px;
  overflow-y: auto;
}

.foot {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 22px 14px;
}
</style>
