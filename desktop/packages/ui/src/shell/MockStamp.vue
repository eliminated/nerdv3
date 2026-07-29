<script setup lang="ts">
/**
 * Wraps placeholder content. Every region rendering example data renders inside
 * one of these — the stamp is the honesty contract (spec §2): the UI never
 * presents unbuilt capability as real.
 *
 * `test/honesty.test.ts` requires any component importing `example/example-data`
 * to render one of these, so removing a stamp is a test failure rather than a
 * quiet promotion of a mock to a feature.
 */
defineProps<{ label: string }>();
</script>

<template>
  <div class="stamp-wrap" data-mock-stamp>
    <div class="stamp-body"><slot /></div>
    <span class="stamp-label na-kicker">{{ label.toUpperCase() }}</span>
  </div>
</template>

<style scoped>
.stamp-wrap {
  position: relative;
  width: 100%;
}

.stamp-body {
  border: 1px solid color-mix(in srgb, var(--na-ink) 25%, transparent);
  padding: 24px 14px 14px;
  height: 100%;
}

.stamp-label {
  position: absolute;
  top: 0;
  right: 0;
  background: var(--na-stamp);
  color: var(--na-ground);
  font-size: 9px;
  padding: 3px 8px;
}
</style>
