import { readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

import { expect, test } from 'vitest';

/**
 * The honesty rule, made executable (spec §2, §7.3).
 *
 * The UI never presents unbuilt capability as real. In the Flutter build that
 * was enforced by convention plus a grep; here the grep runs in CI.
 */

const SRC = resolve(process.cwd(), 'src');

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const p = resolve(dir, entry);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const all = walk(SRC);
const components = all.filter((p) => p.endsWith('.vue'));
const rel = (p: string): string => p.slice(SRC.length + 1).replaceAll('\\', '/');

test('there are components to scan', () => {
  // Without this, both guards below pass vacuously on an empty list — they
  // assert empty offender arrays. Same reasoning as theme.test.ts.
  expect(components.length).toBeGreaterThan(0);
});

test('every component that imports example data also renders a MockStamp', () => {
  // Fails when a view renders example data with no stamp at all — which is the
  // moment a placeholder silently becomes a claim.
  //
  // ITS LIMIT, stated rather than hidden: this proves a stamp is present in the
  // file, not that every example value sits inside one. A component could
  // import both and render half its placeholder content outside the stamp. That
  // residual is on review, and it is why each view's stamp labels are part of
  // the port checklist rather than left to judgement.
  const offenders = components
    .filter((p) => {
      const text = readFileSync(p, 'utf8');
      return /example\/example-data/.test(text) && !text.includes('MockStamp');
    })
    .map(rel);
  expect(offenders).toEqual([]);
});

test('placeholder content is imported from exactly one module', () => {
  // Fails if a second placeholder module appears anywhere in src/. The
  // inventory rule is "grep the importers of example-data" — a second source
  // of mock content makes that inventory silently incomplete, which is worse
  // than having no rule, because the rule would still read as complete.
  const offenders = all
    .filter((p) => p.endsWith('.vue') || p.endsWith('.ts'))
    .filter((p) => !rel(p).startsWith('example/'))
    .filter((p) => !rel(p).endsWith('MockStamp.vue'))
    .filter((p) => /\bmock[A-Z_]|\bplaceholderData\b|\bdummyData\b|\bfakeData\b/.test(
      readFileSync(p, 'utf8'),
    ))
    .map(rel);
  expect(offenders).toEqual([]);
});
