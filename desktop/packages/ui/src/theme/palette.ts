/**
 * The design's flat marker swatches, ported from `markerPalette` in
 * app-flutter/lib/core/theme/modernist.dart.
 *
 * These live in the theme layer rather than in the dialog that renders them,
 * because they are design tokens and the rule is that colours have one home.
 * The colour guard in `test/theme.test.ts` is what moved them here — it fired
 * on a component holding the list, which is exactly what it is for.
 *
 * They are TypeScript rather than CSS custom properties because the value is
 * stored: `subjects.color` holds one of these strings, and `core`'s
 * `normaliseColor` validates the `#RRGGBB` shape on the way in.
 */
export const MARKER_PALETTE: readonly string[] = [
  '#EC3013',
  '#E8A13A',
  '#E5CE4C',
  '#4C8A50',
  '#3E7BB0',
  '#5F5AA8',
  '#A4509B',
  '#7A6A5C',
];
