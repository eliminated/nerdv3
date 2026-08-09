import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [vue()],
  test: {
    include: ['test/**/*.test.ts'],
    // jsdom has NO layout engine. Nothing in this package can see a broken
    // layout, and no test here may assert geometry — it would be measuring
    // jsdom's defaults, not the design. Whether the window looks right stays a
    // manual check owned by Isaac (spec §8, risk 3).
    environment: 'jsdom',
  },
});
