import { describe, expect, it } from 'vitest';
import { DeadlineWindowRule, DropAlertRule } from './alert-rule';
import type { Deadline } from './domain';

const snap = (changePct: number) => ({
  symbol: 'X',
  current: 1,
  previousClose: 1,
  changePct,
  at: new Date(),
});

describe('DropAlertRule', () => {
  it('fires at or beyond the threshold, not above it', () => {
    const rule = new DropAlertRule(5);
    expect(rule.isSatisfiedBy(snap(-5))).toBe(true);
    expect(rule.isSatisfiedBy(snap(-7.2))).toBe(true);
    expect(rule.isSatisfiedBy(snap(-4.9))).toBe(false);
    expect(rule.isSatisfiedBy(snap(6))).toBe(false);
  });

  it('uses the per-ticker override over the default', () => {
    expect(DropAlertRule.forItem({ dropAlertPct: 3 }, 5).thresholdPct).toBe(3);
    expect(DropAlertRule.forItem({ dropAlertPct: null }, 5).thresholdPct).toBe(5);
  });
});

describe('DeadlineWindowRule', () => {
  const now = new Date('2026-01-01T00:00:00Z');
  const dl = (hoursFromNow: number, status: Deadline['status'] = 'OPEN'): Deadline => ({
    id: 'd',
    title: 't',
    dueAt: new Date(now.getTime() + hoursFromNow * 3_600_000),
    source: 'MANUAL',
    account: null,
    sourceMsgId: null,
    status,
  });

  it('fires only for OPEN deadlines inside the window', () => {
    const rule = new DeadlineWindowRule(48, () => now);
    expect(rule.isSatisfiedBy(dl(10))).toBe(true);
    expect(rule.isSatisfiedBy(dl(48))).toBe(true);
    expect(rule.isSatisfiedBy(dl(49))).toBe(false);
    expect(rule.isSatisfiedBy(dl(-1))).toBe(false);
    expect(rule.isSatisfiedBy(dl(10, 'DONE'))).toBe(false);
  });
});
