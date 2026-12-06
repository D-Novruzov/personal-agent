import { describe, expect, it } from 'vitest';
import { NotFoundException } from '@nestjs/common';
import type { NewWatchlistItem, WatchlistItem, WatchlistRepository } from '@agent/core';
import { WatchlistService } from './watchlist.service';

class FakeWatchlist implements WatchlistRepository {
  rows: WatchlistItem[] = [
    { ticker: 'NVDA', dropAlertPct: null, addedAt: new Date('2026-12-01T00:00:00.000Z') },
  ];

  async list() {
    return this.rows;
  }
  async add(item: NewWatchlistItem) {
    this.rows = this.rows.filter((row) => row.ticker !== item.ticker);
    this.rows.push({
      ticker: item.ticker,
      dropAlertPct: item.dropAlertPct ?? null,
      addedAt: new Date('2026-12-02T00:00:00.000Z'),
    });
    return this.rows[this.rows.length - 1]!;
  }
  async remove(ticker: string) {
    this.rows = this.rows.filter((row) => row.ticker !== ticker);
  }
}

describe('WatchlistService', () => {
  it('omits null thresholds in API data and normalizes added symbols', async () => {
    const service = new WatchlistService(new FakeWatchlist());
    await expect(service.list()).resolves.toEqual([{ ticker: 'NVDA' }]);
    await expect(service.add({ ticker: ' aapl ', dropAlertPct: 4 })).resolves.toContainEqual({
      ticker: 'AAPL',
      dropAlertPct: 4,
    });
  });

  it('returns not found when removing a symbol that is not configured', async () => {
    const service = new WatchlistService(new FakeWatchlist());
    await expect(service.remove('UNKNOWN')).rejects.toBeInstanceOf(NotFoundException);
  });
});
