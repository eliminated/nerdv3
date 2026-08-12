import type { ActiveSessionSnapshot } from '@nerdyapp/core';

/**
 * Everything the window-state machine may do to the window — handed IN, so the
 * machine is testable without Electron and Electron never leaks into the logic.
 */
export interface FocusWindow {
  setFullScreen(on: boolean): void;
  setAlwaysOnTop(on: boolean): void;
  blockSleep(): void;
  unblockSleep(): void;
}

/**
 * The focused window-state machine (P32A task 1, spec §3).
 *
 * DECLARATIVE, not evented: `sync(snapshot)` reconciles the window against the
 * truth the SessionController just resolved to. Whatever interleaving of
 * start/pause/end produced that snapshot, the window matches it afterwards —
 * which is why this observes from the IPC boundary and the twice-hardened
 * controller is not touched.
 *
 * THE FAIL-OPEN INVARIANT (focus-enforcement.md §2.3): restriction state is the
 * one boolean below and lives nowhere else — never a file, never a column,
 * never a setting. Process death therefore releases everything by
 * construction, and the crash harness asserts it against the built app: armed
 * = restricted, relaunched = not. The import guard in the test file is what
 * keeps "in-memory" true over time.
 */
export class FocusedModeController {
  private restricted = false;

  constructor(private readonly win: FocusWindow) {}

  sync(snapshot: ActiveSessionSnapshot | null): void {
    const shouldRestrict = snapshot !== null && snapshot.mode === 'focused';
    if (shouldRestrict === this.restricted) return; // idempotent: pause ticks must not re-enter fullscreen
    this.restricted = shouldRestrict;
    if (shouldRestrict) {
      this.win.setFullScreen(true);
      this.win.setAlwaysOnTop(true);
      this.win.blockSleep();
    } else {
      this.win.setFullScreen(false);
      this.win.setAlwaysOnTop(false);
      this.win.unblockSleep();
    }
  }

  /** The will-quit path. Releases a standing restriction; a no-op otherwise. */
  dispose(): void {
    this.sync(null);
  }
}
