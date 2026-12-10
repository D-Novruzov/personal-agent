import type { Deadline, WatchlistItem } from './domain';
import type { MarketSnapshot } from './market';

/** Specification: a composable predicate. */
export interface AlertRule<T> {
  isSatisfiedBy(subject: T): boolean;
}

/** Fires when a ticker fell by at least `thresholdPct` (e.g. 5 → −5% or worse). */
export class DropAlertRule implements AlertRule<MarketSnapshot> {
  constructor(public readonly thresholdPct: number) {}

  isSatisfiedBy(snapshot: MarketSnapshot): boolean {
    return snapshot.changePct <= -Math.abs(this.thresholdPct);
  }

  /** Per-ticker override wins over the default from Settings. */
  static forItem(item: Pick<WatchlistItem, 'dropAlertPct'>, defaultPct: number): DropAlertRule {
    return new DropAlertRule(item.dropAlertPct ?? defaultPct);
  }
}

/** Fires for OPEN deadlines due within the next `windowHours` (not overdue ones already past). */
export class DeadlineWindowRule implements AlertRule<Deadline> {
  constructor(
    public readonly windowHours: number,
    private readonly now: () => Date = () => new Date(),
  ) {}

  isSatisfiedBy(deadline: Deadline): boolean {
    if (deadline.status !== 'OPEN') return false;
    const ms = deadline.dueAt.getTime() - this.now().getTime();
    return ms >= 0 && ms <= this.windowHours * 3_600_000;
  }
}

/** Fires for OPEN deadlines that are past due by at most `maxDays` (default 7). */
export class OverdueDeadlineRule implements AlertRule<Deadline> {
  constructor(
    public readonly maxDays = OVERDUE_MAX_DAYS,
    private readonly now: () => Date = () => new Date(),
  ) {}

  isSatisfiedBy(deadline: Deadline): boolean {
    if (deadline.status !== 'OPEN') return false;
    const ms = this.now().getTime() - deadline.dueAt.getTime();
    return ms > 0 && ms <= this.maxDays * 86_400_000;
  }
}

/**
 * What a notification is about; one notification per (kind, subject, local date).
 * `brief`: the morning-brief push (subject "scheduled", or "manual:<job id>").
 */
export type AlertKind = 'drop' | 'deadline' | 'overdue' | 'job-failed' | 'brief' | 'other';

/** AlertSent key, e.g. "drop:NVDA", "deadline:<id>", "overdue:<id>". */
export const alertKey = (kind: AlertKind, subject: string): string =>
  `${kind}:${kind === 'drop' ? subject.trim().toUpperCase() : subject.trim()}`;

export const OVERDUE_MAX_DAYS = 7;
export const DEFAULT_DROP_ALERT_PCT = 5;
export const DEFAULT_DEADLINE_WARNING_HOURS = 48;
/** Days of UNIVERSITY inbox (read or unread) scanned for deadlines. */
export const DEFAULT_DEADLINE_SCAN_DAYS = 15;
