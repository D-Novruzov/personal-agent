import { describe, expect, it } from 'vitest';
import {
  upstreamErrorForStatus,
  type MarketData,
  type Quote,
  type WatchlistItem,
} from '@agent/core';
import { prefetchMarket, renderMarket } from './market-context';

const item = (ticker: string, dropAlertPct: number | null = null): WatchlistItem => ({
  ticker,
  dropAlertPct,
  addedAt: new Date(),
});

function market(moves: Record<string, number>, at: Date, calls: string[] = []): MarketData {
  return {
    getQuote: async (symbol: string): Promise<Quote> => {
      calls.push(symbol);
      if (symbol === 'SMH') throw upstreamErrorForStatus('Finnhub', 403, 'no access');
      if (symbol === 'BOOM') throw new Error('socket hang up');
      const changePct = moves[symbol] ?? 0;
      return { symbol, current: 100, previousClose: 100, change: changePct, changePct, at };
    },
    getCompanyNews: async () => [],
    getEarningsCalendar: async () => [],
  };
}

// Tuesday 2026-12-08, 12:00 New York: markets open, quote from today.
const OPEN_NOW = new Date('2026-12-08T17:00:00Z');
// Sunday 2026-12-06 07:30 Tbilisi: markets closed, Friday's quote.
const SUNDAY = new Date('2026-12-06T03:30:00Z');
const FRIDAY_CLOSE = new Date('2026-12-04T21:00:00Z');

describe('prefetchMarket: drop decisions in code', () => {
  it('fetches every ticker once, sequentially, and lists the crossings', async () => {
    const calls: string[] = [];
    const ctx = await prefetchMarket(
      market({ NVDA: -7.1, AAPL: -2, AVGO: -3.4 }, OPEN_NOW, calls),
      [item('NVDA'), item('AAPL'), item('AVGO', 3), item('SMH'), item('BOOM')],
      5,
      { now: OPEN_NOW, minIntervalMs: 0 },
    );
    expect(calls).toEqual(['NVDA', 'AAPL', 'AVGO', 'SMH', 'BOOM']);
    expect(ctx.marketsOpenToday).toBe(true);
    // NVDA crosses the default 5%, AVGO its own 3%; AAPL does not.
    expect(ctx.crossings.map((r) => [r.symbol, r.thresholdPct])).toEqual([
      ['NVDA', 5],
      ['AVGO', 3],
    ]);
    expect(ctx.rows.find((r) => r.symbol === 'SMH')).toMatchObject({ available: false });
    // A failing ticker is listed, not fatal.
    expect(ctx.rows.find((r) => r.symbol === 'BOOM')).toMatchObject({
      available: false,
      reason: expect.stringMatching(/request failed: socket hang up/),
    });
    const block = renderMarket(ctx);
    expect(block).toMatch(/- NVDA: 100 -7\.10% \(threshold 5%, crossesThreshold yes\)/);
    expect(block).toMatch(/- AAPL: 100 -2\.00% \(threshold 5%, crossesThreshold no\)/);
    expect(block).toMatch(/- SMH: unavailable/);
  });

  it('markets closed (weekend): data is stale, no crossings, the block says so', async () => {
    const ctx = await prefetchMarket(market({ NVDA: -7.1 }, FRIDAY_CLOSE), [item('NVDA')], 5, {
      now: SUNDAY,
      minIntervalMs: 0,
    });
    expect(ctx.marketsOpenToday).toBe(false);
    expect(ctx.lastSession).toBe('2026-12-04');
    expect(ctx.rows[0]).toMatchObject({ stale: true, crossesThreshold: false });
    expect(ctx.crossings).toEqual([]);
    expect(renderMarket(ctx)).toMatch(/^Markets closed today/);
  });
});
