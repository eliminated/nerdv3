/**
 * Counts user interactions MECHANICALLY (spec §7.2): pointer-downs and
 * key-downs, observed at the document's capture phase.
 *
 * This is the DOM analogue of Flutter's `pointerRouter` global route plus its
 * `HardwareKeyboard` handler. Capture phase matters: a dialog teleported to
 * `document.body` is outside the component's own subtree, so a listener
 * attached to the wrapper would not see events inside it — the same reason the
 * Flutter counter used a global route rather than a wrapper.
 *
 * A hand-counted budget test is just a restatement of its own taps. This sees
 * every event the browser dispatches, so a required interaction cannot hide.
 *
 * `pointerdown`, NOT `click`: a real click dispatches both, and counting both
 * would report two interactions for one. Flutter counted `PointerDownEvent`
 * for exactly this reason.
 */
export class InteractionCounter {
  private n = 0;

  get count(): number {
    return this.n;
  }

  private readonly bump = (): void => {
    this.n += 1;
  };

  attach(): void {
    document.addEventListener('pointerdown', this.bump, true);
    document.addEventListener('keydown', this.bump, true);
  }

  detach(): void {
    document.removeEventListener('pointerdown', this.bump, true);
    document.removeEventListener('keydown', this.bump, true);
  }

  reset(): void {
    this.n = 0;
  }
}
