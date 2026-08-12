import type { ActiveSessionSnapshot } from '@nerdyapp/core';

/**
 * The kinds this module may write — a UNION, not a string.
 *
 * `rules.ts` predicts this exact module: "the realistic accident is not malice,
 * it is Phase 3's window watcher writing kind: app_switch_${slug(appName)}".
 * A union makes that a compile error rather than a review someone has to
 * remember to do, and core's closed set still refuses it twice more — at the
 * push (`pushSessionEvent`) and at the write (`logSessionEvent`).
 *
 * The log records the KIND of event and never which application was involved
 * (data-model.md §3.6). That is structural here rather than a matter of
 * behaving: a window blur carries no identity, and nothing in this file asks
 * the OS for one.
 */
export type EscapeKind = 'app_switch' | 'device_locked';

/** Runtime mirror of the union, so a test can hold it against core's KINDS. */
export const ESCAPE_KINDS: readonly EscapeKind[] = ['app_switch', 'device_locked'];

/**
 * Below this, a switch-away is not an interruption (spec §7 risk 2).
 *
 * Win+Tab flicker, a screenshot tool taking focus for a frame, a toast: these
 * blur the window without the user having gone anywhere. The floor is
 * PROVISIONAL and is deliberately NOT decision E1's `N` — E1 is the idle
 * threshold, it is a different number, and it is to be chosen from the data
 * this module produces. Do not conflate them.
 */
export const MIN_AWAY_MS = 1_000;

/**
 * `rules.ts` refuses a duration past a day, and every write here is
 * fire-and-forget from an event handler, so a refusal is a silently lost row.
 * A capped row still says an absence happened; no row says nothing did.
 */
const MAX_AWAY_S = 86_400;

export interface EscapeDeps {
  snapshot: () => ActiveSessionSnapshot | null;
  logEscape: (a: {
    sessionId: string;
    kind: EscapeKind;
    occurredAt: Date;
    durationS: number;
  }) => Promise<void>;
  /** Rings the renderer's doorbell — `pushSessionEvent(wc, kind)` in production. */
  push: (kind: EscapeKind) => void;
  /**
   * Is the window in the foreground right now?
   *
   * Needed because this machine tracks EDGES: it re-arms on a `blur`, and a
   * window that never regained focus will never fire another one. After a
   * return signal that leaves the window in the background, the level has to be
   * read directly or the next escape has no edge to start on.
   */
  isWindowFocused: () => boolean;
  now: () => Date;
}

interface Absence {
  readonly sessionId: string;
  readonly kind: EscapeKind;
  readonly since: Date;
}

/**
 * The escape log (P32B, spec §3 items 1–2, decision E4).
 *
 * ## The law
 *
 * ONE ROW PER COMPLETED ABSENCE, written on the RETURN — the same law the pause
 * log obeys, and for the same reason: an append-only log is what the union-dedup
 * sync strategy relies on (V3 spec §4.4), so nothing is written until its
 * duration is known and nothing is ever updated afterwards. The corollary is
 * that an absence which never completes writes NOTHING, exactly as the pause a
 * crash died inside wrote nothing — confirmed at the keyboard in P31D, where the
 * recovered session carried one `manual_pause` row and not two.
 *
 * An absence starts only when a FOCUSED session is live and RUNNING: plain
 * sessions are untouched (E3), and a paused user is expected to leave (E4).
 *
 * ## Why there is one absence and not two
 *
 * Windows blurs the window when it locks the screen. Tracking `app_switch` and
 * `device_locked` independently therefore writes two rows for one walk away. So
 * there is a single absence, and a lock TAKES OVER the one a blur opened —
 * keeping the original `since`, because the user left when they left, not when
 * the lock screen appeared.
 *
 * ## The first return signal wins
 *
 * Both `focus` and `unlock-screen` mean "the user is back", and Windows does not
 * promise which arrives first, so WHICHEVER LANDS FIRST closes the absence and
 * the other finds nothing to do. The kind is decided by how the absence STARTED,
 * never by how it ended, so a lock still records `device_locked` even when the
 * focus beat the unlock to it.
 *
 * The rejected alternative was "each kind is closed only by its own signal",
 * which an independent review broke twice. A `lock-screen` with no paired
 * `unlock-screen` — fast user switching, a screensaver, a missed event on resume
 * — wedged the watcher for the rest of the session, silently swallowing every
 * later escape. And when the focus beat the unlock, an alt-tab in between was
 * swallowed whole: the absence was still open, so `begin` refused, and a real
 * five-minute escape produced no row at all.
 *
 * ## Edges, and the one place the level has to be read
 *
 * This machine arms on a `blur`, and a window that never regained focus will
 * never fire another one. So after `unlock-screen` closes an absence, it asks
 * whether the window is actually in the foreground; if it is not, the user
 * unlocked into some other application and a fresh `app_switch` absence starts
 * there. Without it, unlocking and going straight to another app recorded the
 * lock and then nothing at all, however long they stayed away.
 *
 * ## Absences the APP caused are not the user's escapes
 *
 * Opening the Do-Not-Disturb deep link and opening the backup file dialog both
 * take the foreground away, from a button this app puts in front of the user
 * during a focused session. Logging those as switch-aways would record an escape
 * every time someone followed the app's own advice, in a log that is append-only
 * and is the dataset decision E1's `N` must be chosen from. `expectOwnForegroundChange()`
 * mutes exactly the next one. The cost is honest and deliberate: if the user
 * wanders off after opening Settings, that absence goes unrecorded — one missing
 * row beats a systematic false one.
 *
 * ## Fail open (focus-enforcement.md §2.1/§2.3)
 *
 * Nothing here can block anything, and nothing can be blocked on it. Absence
 * state is the one field below, never persisted, so process death releases it.
 * Every write is awaited by a caller that voids and logs the rejection, and
 * `away` is cleared BEFORE the await, so a full disk costs a row we regret
 * rather than a watcher that has quietly stopped working.
 */
export class EscapeWatcher {
  private away: Absence | null = null;
  /** The app is about to take the foreground itself — mute the next absence. */
  private ownForegroundChange = false;

  constructor(private readonly deps: EscapeDeps) {}

  /**
   * Main is about to put another window in front of this one deliberately (the
   * DND deep link, the backup save dialog). The blur that follows is the app's
   * doing, not the user leaving, so it opens no absence.
   *
   * Cleared by the return, so it mutes exactly one departure and cannot latch.
   */
  expectOwnForegroundChange(): void {
    this.ownForegroundChange = true;
  }

  windowBlurred(): void {
    this.begin('app_switch');
  }

  screenLocked(): void {
    const away = this.away;
    if (away === null) {
      this.begin('device_locked');
      return;
    }
    // Take over the absence the accompanying blur opened, keeping its start.
    if (away.kind === 'app_switch') this.away = { ...away, kind: 'device_locked' };
  }

  windowFocused(): Promise<void> {
    // The user is demonstrably back, whatever took them away and whichever
    // return signal this is. The kind was decided when the absence started.
    this.ownForegroundChange = false;
    return this.close();
  }

  async screenUnlocked(): Promise<void> {
    const had = this.away !== null;
    this.ownForegroundChange = false;
    await this.close();
    // The unlock can land before the window regains focus, and a window that
    // never lost focus again fires no further `blur`. Read the level here or
    // the next escape has no edge to start on.
    if (had && !this.deps.isWindowFocused()) this.begin('app_switch');
  }

  /**
   * Reconcile after every session mutation settles — the same declarative seam
   * `FocusedModeController` uses, and for the same reason: the twice-hardened
   * `SessionController` gets no new lifecycle callbacks. Whatever interleaving
   * the controller resolved to, the absence matches it afterwards.
   */
  async sync(snapshot: ActiveSessionSnapshot | null): Promise<void> {
    const away = this.away;
    if (away === null) return;

    const same = snapshot !== null && snapshot.id === away.sessionId;
    if (same && snapshot.pauseStartedAtMs === null) return; // nothing changed for us

    this.away = null;
    // Paused while away: DISCARDED, not flushed. The pause row already accounts
    // for that span, and one absence must never be counted twice under two
    // kinds in a log that can never be corrected.
    if (same) return;
    // The session ended, or a different one is live. E4: the row is written with
    // the duration up to that point.
    await this.write(away, this.deps.now());
  }

  private begin(kind: EscapeKind): void {
    // Idempotent: a burst of blurs must not restart the clock, or a ten-minute
    // absence would be recorded from the last of them.
    if (this.away !== null) return;
    // The app sent them there. Consumed here rather than at the return, so a
    // muted departure cannot silently mute a later real one.
    if (this.ownForegroundChange) {
      this.ownForegroundChange = false;
      return;
    }
    const s = this.deps.snapshot();
    if (s === null || s.mode !== 'focused' || s.pauseStartedAtMs !== null) return;
    this.away = { sessionId: s.id, kind, since: this.deps.now() };
  }

  private async close(): Promise<void> {
    const away = this.away;
    if (away === null) return;
    // CLEARED BEFORE THE AWAIT, never after — the rule `SessionController`
    // exists to state. A rejected write must not leave the watcher stuck away
    // forever, and a second return arriving mid-write must not write the same
    // absence twice.
    this.away = null;
    await this.write(away, this.deps.now());
  }

  private async write(away: Absence, until: Date): Promise<void> {
    const ms = until.getTime() - away.since.getTime();
    if (ms < MIN_AWAY_MS) return;
    await this.deps.logEscape({
      sessionId: away.sessionId,
      kind: away.kind,
      occurredAt: away.since,
      /*
       * The UPPER clamp is live and is the one that matters: see MAX_AWAY_S.
       *
       * The lower one is currently UNREACHABLE and is kept deliberately — the
       * floor above returns for anything under a second, negatives included, so
       * `Math.max` can never change the value today. It stays because D2 is
       * expected to revisit that floor, and a floor of 0 puts a non-monotonic
       * wall clock (an NTP correction mid-absence) straight into a column no
       * CHECK constraint guards. Do not read the test as proving this branch: a
       * review probed it and deleting `Math.max` left every test green.
       */
      durationS: Math.min(MAX_AWAY_S, Math.max(0, Math.trunc(ms / 1000))),
    });
    // AFTER the write, never before: the doorbell tells the renderer to re-read,
    // and a renderer that re-read first would cache a session detail without the
    // row it was just told about — freshness inverted.
    this.deps.push(away.kind);
  }
}
