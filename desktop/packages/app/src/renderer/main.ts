import { createApp } from 'vue';

import { AppRoot } from '@nerdyapp/ui';
import '@nerdyapp/ui/theme.css';

/**
 * The renderer is three lines on purpose. Every component, and all of the read
 * state, lives in `@nerdyapp/ui`, which imports no Electron and never reads
 * the preload global — that object is handed IN, here, as a `Gateway`
 * (V3 spec §5). That is what lets the test executable, and every component
 * test, run the same UI against a different binding.
 */
// ESLint's TypeScript parser cannot resolve a `.vue` single-file component, so
// `AppRoot` lands as `error`-typed and the props argument reads as unsafe. The
// type checking is real and does happen — `npm run typecheck` runs vue-tsc,
// which parses SFCs natively and checks inside them.
// eslint-disable-next-line @typescript-eslint/no-unsafe-argument
createApp(AppRoot, { gateway: window.nerdy }).mount('#app');
