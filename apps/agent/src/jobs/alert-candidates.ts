import { alertKey, type AlertKind } from '@agent/core';
import type { MarketContext } from '@agent/agent';
import type { RunAlertsPayload } from '@agent/contracts';

/** Something the daily alert run must notify about, decided in code. */
export interface AlertCandidate {
  kind: Extract<AlertKind, 'drop' | 'deadline' | 'overdue'>;
  /** Ticker (drop) or deadline id (deadline, overdue). */
  subject: string;
  /** AlertSent key, e.g. "drop:NVDA". */
  key: string;
  /** One line for the task prompt. */
  line: string;
}

const pct = (n: number) => `${n > 0 ? '+' : ''}${n.toFixed(2)}%`;

/**
 * Deterministic alert decisions: fresh drop-threshold crossings (DropAlertRule,
 * applied by prefetchMarket; none when markets are closed), deadlines inside
 * the warning window (DeadlineWindowRule) and overdue deadlines
 * (OverdueDeadlineRule), minus everything already notified today.
 */
export function alertCandidates(
  market: MarketContext,
  payload: Pick<RunAlertsPayload, 'dueDeadlines' | 'overdueDeadlines'>,
  alreadyNotified: ReadonlySet<string> = new Set(),
): AlertCandidate[] {
  const all: AlertCandidate[] = [
    ...market.crossings.map((r) => ({
      kind: 'drop' as const,
      subject: r.symbol,
      key: alertKey('drop', r.symbol),
      line: `drop ${r.symbol}: ${r.price} ${pct(r.changePct ?? 0)}, crosses its ${r.thresholdPct}% drop threshold`,
    })),
    ...payload.dueDeadlines.map((d) => ({
      kind: 'deadline' as const,
      subject: d.id,
      key: alertKey('deadline', d.id),
      line: `deadline ${d.id}: "${d.title}" due ${d.dueAt}`,
    })),
    ...(payload.overdueDeadlines ?? []).map((d) => ({
      kind: 'overdue' as const,
      subject: d.id,
      key: alertKey('overdue', d.id),
      line: `overdue ${d.id}: "${d.title}" was due ${d.dueAt} and is still open`,
    })),
  ];
  return all.filter((c) => !alreadyNotified.has(c.key));
}
