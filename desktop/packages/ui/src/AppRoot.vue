<script setup lang="ts">
import type { Gateway } from './data/gateway.js';
import { createStore, provideStore } from './data/store.js';
import AppShell from './shell/AppShell.vue';

/**
 * The package's single entry point.
 *
 * `app` mounts this with the preload object; tests mount it with a
 * fixture-backed gateway. Nothing below here knows which one it got, which is
 * V3 spec §5's promise made structural rather than aspirational.
 */
const props = defineProps<{ gateway: Gateway }>();

provideStore(createStore(props.gateway));
</script>

<template>
  <AppShell />
</template>
