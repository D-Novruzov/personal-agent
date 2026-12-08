import { DEFAULT_DEADLINE_SCAN_DAYS, type Deadline } from '@agent/core';

/** Bounds for Settings.deadlineScanDays (also enforced by the settings schema). */
export const DEADLINE_SCAN_DAYS_MIN = 1;
export const DEADLINE_SCAN_DAYS_MAX = 60;

/**
 * Gmail query for deadline scanning: everything in the inbox from the last
 * `days` days, read or unread, excluding the user's own mail. Deliberately no
 * `is:unread`: a deadline email the user already opened is still a deadline.
 */
export function deadlineScanQuery(days: number = DEFAULT_DEADLINE_SCAN_DAYS): string {
  const n = Number.isFinite(days)
    ? Math.min(DEADLINE_SCAN_DAYS_MAX, Math.max(DEADLINE_SCAN_DAYS_MIN, Math.round(days)))
    : DEFAULT_DEADLINE_SCAN_DAYS;
  return `in:inbox -from:me newer_than:${n}d`;
}

/**
 * Email ids that already produced a recorded deadline (any status, so a done
 * or dismissed one is not re-extracted). Rendered into the brief's
 * <deadlines> block so the agent skips those emails.
 */
export function recordedSourceIds(deadlines: Pick<Deadline, 'sourceMsgId'>[]): string[] {
  const ids = deadlines.map((d) => d.sourceMsgId).filter((id): id is string => !!id);
  return [...new Set(ids)];
}

export function renderRecordedSources(deadlines: Pick<Deadline, 'sourceMsgId'>[]): string {
  const ids = recordedSourceIds(deadlines);
  return ids.length ? ids.join(', ') : '(none)';
}
