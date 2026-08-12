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
 * the lock screen appeared. Symmetrically, the focus that arrives with an unlock
 * does not close a `device_locked` absence: Windows does not promise whether
 * `focus` or `unlock-screen` lands first, so each kind is closed only by its own
 * signal.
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

  constructor(private readonly deps: EscapeDeps) {}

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
    if (this.away?.kind !== 'app_switch') return Promise.resolve();
    return this.close();
  }

  screenUnlocked(): Promise<void> {
    if (this.away?.kind !== 'device_locked') return Promise.resolve();
    return this.close();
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
      // Clamped at both ends. Below: the wall clock is not monotonic, so an NTP
      // correction mid-absence would otherwise store a negative — the same
      // reason `pauseSpanSeconds` clamps. Above: see MAX_AWAY_S.
      durationS: Math.min(MAX_AWAY_S, Math.max(0, Math.trunc(ms / 1000))),
    });
    // AFTER the write, never before: the doorbell tells the renderer to re-read,
    // and a renderer that re-read first would cache a session detail without the
    // row it was just told about — freshness inverted.
    this.deps.push(away.kind);
  }
}
