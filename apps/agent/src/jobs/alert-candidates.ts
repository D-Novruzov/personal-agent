import { alertKey, type AlertKind } from '@agent/core';
import type { MarketContext } from '@agent/agent';
import type { RunAlertsPayload } from '@agent/contracts';

/** A drop past its threshold, from the pre-fetched quotes. */
export interface DropFacts {
  ticker: string;
  price: number | null;
  changePct: number;
  thresholdPct: number;
}

/** A deadline inside the warning window, or overdue. */
export interface DeadlineFacts {
  id: string;
  title: string;
  dueAt: string;
}

/** Something the daily alert run must notify about, decided in code. */
export type AlertCandidate = {
  /** Ticker (drop) or deadline id (deadline, overdue). */
  subject: string;
  /** AlertSent key, e.g. "drop:NVDA". */
  key: string;
  /** One line for the task prompt. */
  line: string;
} & (
  | { kind: Extract<AlertKind, 'drop'>; drop: DropFacts }
  | { kind: Extract<AlertKind, 'deadline' | 'overdue'>; deadline: DeadlineFacts }
);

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
    ...market.crossings.map((r): AlertCandidate => ({
      kind: 'drop',
      subject: r.symbol,
      key: alertKey('drop', r.symbol),
      line: `drop ${r.symbol}: ${r.price} ${pct(r.changePct ?? 0)}, crosses its ${r.thresholdPct}% drop threshold`,
      drop: {
        ticker: r.symbol,
        price: r.price ?? null,
        changePct: r.changePct ?? 0,
        thresholdPct: r.thresholdPct,
      },
    })),
    ...payload.dueDeadlines.map((d): AlertCandidate => ({
      kind: 'deadline',
      subject: d.id,
      key: alertKey('deadline', d.id),
      line: `deadline ${d.id}: "${d.title}" due ${d.dueAt}`,
      deadline: d,
    })),
    ...(payload.overdueDeadlines ?? []).map((d): AlertCandidate => ({
      kind: 'overdue',
      subject: d.id,
      key: alertKey('overdue', d.id),
      line: `overdue ${d.id}: "${d.title}" was due ${d.dueAt} and is still open`,
      deadline: d,
    })),
  ];
  return all.filter((c) => !alreadyNotified.has(c.key));
}
