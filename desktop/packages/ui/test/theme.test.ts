import { readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

import { expect, test } from 'vitest';

/**
 * Source-level guards on the two rules that no runtime test can see:
 * the package boundary, and the design invariants.
 *
 * These read the tree rather than render it, because what they assert is a
 * property of the SOURCE — "no view reaches for `window.nerdy`" is not
 * observable by mounting a view that happens not to.
 */

// NOT `import.meta.url`: under vitest's jsdom environment that is an http URL
// served by vite, and `fileURLToPath` throws "The URL must be of scheme file".
// vitest roots the run at the directory holding vitest.config.ts.
const SRC = resolve(process.cwd(), 'src');

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const p = resolve(dir, entry);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const all = walk(SRC);
const sources = all.filter((p) => p.endsWith('.vue') || p.endsWith('.ts'));
const styles = all.filter((p) => p.endsWith('.vue') || p.endsWith('.css'));
const rel = (p: string): string => p.slice(SRC.length + 1).replaceAll('\\', '/');

test('the guards below actually have files to scan', () => {
  // WITHOUT THIS, EVERY GUARD IN THIS FILE PASSES VACUOUSLY. They all assert an
  // empty offender list, so a walk that finds nothing — a wrong cwd, a moved
  // src/ — reads as total compliance. This is V2's "assertions that could not
  // fail" class, applied to the harness rather than the code.
  //
  // Fails when SRC does not resolve to the package's source tree.
  expect(sources.filter((p) => p.endsWith('.vue')).length).toBeGreaterThan(0);
  expect(styles.filter((p) => p.endsWith('.css')).length).toBeGreaterThan(0);
});

test('ui never imports Electron and never reads window.nerdy', () => {
  // This is what makes V3 spec §5's "the renderer never learns which binding it
  // is talking to" enforceable rather than aspirational. The preload object is
  // handed IN as a Gateway; a component that reaches for the global instead has
  // silently coupled the whole package to one of the two executables.
  //
  // Fails when a view calls window.nerdy.listSubjects() directly.
  const offenders = sources
    .filter((p) => {
      const text = readFileSync(p, 'utf8');
      return /from\s+['"]electron['"]/.test(text) || text.includes('window.nerdy');
    })
    .map(rel);
  expect(offenders).toEqual([]);
});

test('no component sets a non-zero border-radius', () => {
  // Zero radius is a design invariant (spec §5.4), not a styling default, and
  // it is the single most visible thing that separates this design from a
  // default component library.
  //
  // Fails when a component is styled with `border-radius: 4px`.
  const offenders = styles.flatMap((p) =>
    [...readFileSync(p, 'utf8').matchAll(/border-radius:\s*([^;}]+)[;}]/g)]
      .filter((m) => (m[1] ?? '').trim() !== '0')
      .map((m) => `${rel(p)}: ${m[0].trim()}`),
  );
  expect(offenders).toEqual([]);
});

test('no component hard-codes a colour', () => {
  // Every colour comes from a --na-* token or from the palette module, so the
  // design language lives in one layer. `src/theme/` is the only place allowed
  // to name a colour — and that scope is what this guard is FOR: it fired on a
  // dialog holding the marker palette inline, which is how the palette ended up
  // in theme/palette.ts where it belongs.
  //
  // Fails when a view writes `color: #EC3013` instead of `var(--na-accent)`.
  const offenders = styles
    .filter((p) => !rel(p).startsWith('theme/'))
    .filter((p) => /#[0-9a-fA-F]{3,8}\b/.test(readFileSync(p, 'utf8')))
    .map(rel);
  expect(offenders).toEqual([]);
});

test('the colour guard covers .ts as well as components', () => {
  // The palette is a .ts module, and the guard's file list is (.vue | .css).
  // Without this the palette could be copied into any other .ts file and the
  // guard would not see it — the exemption would have quietly become a hole.
  //
  // Fails if a .ts file outside theme/ names a colour.
  const offenders = sources
    .filter((p) => p.endsWith('.ts'))
    .filter((p) => !rel(p).startsWith('theme/'))
    .filter((p) => /#[0-9a-fA-F]{6}\b/.test(readFileSync(p, 'utf8')))
    .map(rel);
  expect(offenders).toEqual([]);
});
