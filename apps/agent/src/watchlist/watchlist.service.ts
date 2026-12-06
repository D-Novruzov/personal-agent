import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { WATCHLIST_REPOSITORY } from '@agent/core';
import type { WatchlistRepository } from '@agent/core';
import { watchlistItemSchema, watchlistSchema, type WatchlistItem } from '@agent/contracts';

@Injectable()
export class WatchlistService {
  constructor(@Inject(WATCHLIST_REPOSITORY) private readonly watchlist: WatchlistRepository) {}

  async list(): Promise<WatchlistItem[]> {
    return watchlistSchema.parse(
      (await this.watchlist.list()).map((item) =>
        watchlistItemSchema.parse({
          ticker: item.ticker,
          ...(item.dropAlertPct === null ? {} : { dropAlertPct: item.dropAlertPct }),
        }),
      ),
    );
  }

  async add(input: WatchlistItem): Promise<WatchlistItem[]> {
    const item = watchlistItemSchema.parse(input);
    await this.watchlist.add({
      ticker: item.ticker.toUpperCase(),
      dropAlertPct: item.dropAlertPct,
    });
    return this.list();
  }

  async remove(ticker: string): Promise<WatchlistItem[]> {
    const normalized = ticker.trim().toUpperCase();
    if (!(await this.watchlist.list()).some((item) => item.ticker === normalized)) {
      throw new NotFoundException(`watchlist item ${normalized} not found`);
    }
    await this.watchlist.remove(normalized);
    return this.list();
  }
}
