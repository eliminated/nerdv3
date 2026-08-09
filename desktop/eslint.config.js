import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import vueParser from 'vue-eslint-parser';

export default tseslint.config(
  // `out/` is electron-vite's build output — bundled JS that is not in any
  // tsconfig, so type-aware rules crash on it rather than merely reporting.
  { ignores: ['**/node_modules/**', '**/dist/**', '**/coverage/**', '**/out/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  {
    // ESLint 9's default discovery for `eslint .` is js/mjs/cjs ONLY, so
    // without this the whole TypeScript tree would lint silently clean.
    // Probed: removing this line makes a deliberate `any` in core go unreported.
    files: ['**/*.ts'],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      // Every async-ordering bug this project has found (spec
      // 2026-07-26-phase-2-signal-design.md §4.2) was an un-awaited or
      // mis-ordered promise. This rule is the cheap half of the fix.
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/await-thenable': 'error',
      // Redundant on TypeScript, and wrong: `no-undef` has no idea what `lib`
      // a file compiles under, so it reports `window` in the renderer — which
      // tsc/vue-tsc resolve from `lib: ["DOM"]` and would genuinely error on if
      // it were undefined. typescript-eslint documents this as one to disable.
      'no-undef': 'off',
    },
  },
  {
    // WITHOUT THIS BLOCK, .vue FILES ARE NEVER LINTED AT ALL.
    //
    // The block above scopes the type-aware setup to `files: ['**/*.ts']`, so
    // the `ui` package's components would lint silently clean — the same
    // unfailable-guard shape as ESLint 9's js/mjs/cjs-only discovery, which is
    // already in the gotchas and which this project has now met twice.
    //
    // Probed 2026-07-29: a floating promise inside an SFC's <script setup> is
    // reported with these lines and is NOT reported without them.
    files: ['**/*.vue'],
    languageOptions: {
      parser: vueParser,
      parserOptions: {
        // vue-eslint-parser handles the SFC; the TS parser handles the script
        // block it hands over. `extraFileExtensions` is what makes the
        // project service accept a .vue path at all.
        parser: tseslint.parser,
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
        extraFileExtensions: ['.vue'],
      },
    },
    rules: {
      // See the .ts block: tsc/vue-tsc own undefined-identifier checking.
      'no-undef': 'off',
      // WHAT ESLint CANNOT DO INSIDE AN SFC, stated rather than worked around.
      //
      // ESLint's TypeScript program does not run Vue's <script setup>
      // compilation, so `defineProps` and its siblings have no resolvable type
      // and the no-unsafe-* family reports every macro call as unsafe. That is
      // the same limitation already in the gotchas as "tsc cannot resolve a
      // .vue import at all" — and it is why `npm run typecheck` runs vue-tsc,
      // which DOES compile SFCs and does check inside them.
      //
      // Turning these five off is a statement about which tool owns type
      // checking here, not a suppression: the rules that survive are the ones
      // probed to work in an SFC (2026-07-29), and they are the ones this
      // project actually needs — no-floating-promises caught a real defect in
      // every slice so far.
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
    },
  },
  {
    // The repositories implement Promise-returning ports (V3 spec §5) over a
    // SYNCHRONOUS sqlite driver, so their bodies legitimately never await.
    // `async` is load-bearing anyway: without it a validation failure or a
    // constraint violation would throw synchronously out of a method declared
    // to return a Promise, and `Promise.all([...])` or a bare `.catch()` would
    // then get an uncaught exception instead of a rejection.
    // `**` on purpose: data/fixtures/ holds the second binding, and it is
    // synchronous for the same reason — it is an in-memory implementation of an
    // async port.
    files: ['packages/*/src/data/**/*.ts', 'packages/*/src/db/local-user.ts'],
    rules: { '@typescript-eslint/require-await': 'off' },
  },
  {
    // The same reasoning, one layer out. `ui`'s `Gateway` is a Promise-returning
    // port and `createResource` takes a `() => Promise<T>`; implementations and
    // loaders whose bodies happen to be synchronous still need `async`, because
    // that is what turns a refusal into a REJECTION instead of a synchronous
    // throw out of a Promise-returning function — which neither `.catch()` nor
    // `Promise.all` catches. That defect was found for real in P31A.
    files: ['packages/ui/test/**/*.ts'],
    rules: {
      '@typescript-eslint/require-await': 'off',
      // The .vue limitation again, reaching one file further out: a `.ts` that
      // IMPORTS an SFC gets an `error`-typed binding, because ESLint's program
      // does not run Vue's compiler — so every component passed to `mount()`
      // reads as unsafe. These files are inside ui's tsconfig and ARE checked,
      // by vue-tsc, which resolves SFCs natively. Probed: a genuine type error
      // in a test file turns `npm run typecheck` red.
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
    },
  },
  {
    // Files outside every package tsconfig, so type-aware rules cannot run and
    // would CRASH rather than report: the config files themselves, and the
    // CommonJS Electron guard under scripts/.
    files: ['**/*.config.{js,ts}', '**/*.cjs', '**/*.mjs'],
    extends: [tseslint.configs.disableTypeChecked],
  },
  {
    // The verification scripts are plain Node, outside every package tsconfig
    // on purpose: whether the runtime works must not depend on the build
    // working. The sqlite guard is CommonJS because Electron loads it directly;
    // the build-isolation guard is ESM because it only reads files.
    files: ['**/*.cjs', '**/*.mjs'],
    languageOptions: {
      globals: {
        require: 'readonly',
        module: 'writable',
        exports: 'writable',
        __dirname: 'readonly',
        __filename: 'readonly',
        console: 'readonly',
        process: 'readonly',
        Buffer: 'readonly',
        URL: 'readonly',
        // The crash-recovery harness waits for a marker line before killing the
        // child, so it needs a timeout it can cancel.
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
      },
    },
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
  {
    files: ['**/*.cjs'],
    languageOptions: { sourceType: 'commonjs' },
  },
);
