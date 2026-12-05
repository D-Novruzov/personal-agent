import { Injectable } from '@nestjs/common';
import type { NewWatchlistItem, WatchlistItem, WatchlistRepository } from '@agent/core';
import { PrismaService } from '../prisma.service';

type WatchlistRow = {
  ticker: string;
  dropAlertPct: { toNumber(): number } | null;
  addedAt: Date;
};

const toDomain = (row: WatchlistRow): WatchlistItem => ({
  ticker: row.ticker,
  dropAlertPct: row.dropAlertPct ? row.dropAlertPct.toNumber() : null,
  addedAt: row.addedAt,
});

@Injectable()
export class PrismaWatchlistRepository implements WatchlistRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(): Promise<WatchlistItem[]> {
    const rows = await this.prisma.watchlistItem.findMany();
    return rows.map((r) => toDomain(r as WatchlistRow));
  }

  async add(item: NewWatchlistItem): Promise<WatchlistItem> {
    const row = await this.prisma.watchlistItem.upsert({
      where: { ticker: item.ticker },
      create: { ticker: item.ticker, dropAlertPct: item.dropAlertPct ?? null },
      update: { dropAlertPct: item.dropAlertPct ?? null },
    });
    return toDomain(row as WatchlistRow);
  }

  async remove(ticker: string): Promise<void> {
    await this.prisma.watchlistItem.delete({ where: { ticker } });
  }
}
