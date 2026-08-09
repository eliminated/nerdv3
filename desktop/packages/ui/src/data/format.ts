// From `/rules`, not the package root: these are RUNTIME values, and the root
// export drags the SQLite driver — and with it `node:sqlite` — into a browser
// bundle. Same reasoning as FocusBar's `/domain` import (plan P31C task 12).
import { KIND_MANUAL_PAUSE, KIND_SELF_REPORTED } from '@nerdyapp/core/rules';

/**
 * Display helpers, in one module so no view invents its own formatting.
 *
 * Nothing here computes anything. Elapsed time in particular is NOT derived
 * here — it comes from `ActiveSession.elapsedMs(now)`, so there is exactly one
 * implementation of the timer law (architecture.md §3.4). This module only
 * renders a number that has already been computed correctly.
 */

/** Ported from `formatDuration` in app-flutter's focus_bar.dart. */
export function hhmmss(ms: number): string {
  const total = Math.max(0, Math.trunc(ms / 1000));
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${pad(Math.trunc(total / 3600))}:${pad(Math.trunc((total % 3600) / 60))}:${pad(
    total % 60,
  )}`;
}

/**
 * Ported verbatim from stats_view.dart.
 *
 * An unknown kind falls through as itself rather than becoming "Unknown": the
 * seven kinds are a closed set in `core`, so a string arriving here that is not
 * in this list means the vocabulary changed without this switch — and showing
 * the raw token makes that visible instead of hiding it behind a friendly word.
 */
export function interruptionLabel(kind: string): string {
  switch (kind) {
    case KIND_MANUAL_PAUSE:
      return 'Paused';
    case KIND_SELF_REPORTED:
      return 'Distraction';
    case 'app_switch':
      return 'Switched away';
    case 'exit_attempt':
      return 'Exit attempt';
    case 'notification':
      return 'Notification';
    case 'idle_timeout':
      return 'Idle';
    case 'device_locked':
      return 'Screen locked';
    default:
      return kind;
  }
}

const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

/** "Wednesday · 29 July 2026" — the Today header line. Local time, deliberately. */
export const dateLine = (d: Date): string =>
  `${WEEKDAYS[d.getDay()]!} · ${String(d.getDate())} ${MONTHS[d.getMonth()]!} ${String(
    d.getFullYear(),
  )}`;

/** 24-hour wall time, for interruption rows with no duration. */
export const hhmm = (d: Date): string =>
  `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/** "29 Jul, 14:05" — the history row's started-at. */
export const startedAtLine = (d: Date): string =>
  `${String(d.getDate())} ${MONTHS[d.getMonth()]!.slice(0, 3)}, ${hhmm(d)}`;
