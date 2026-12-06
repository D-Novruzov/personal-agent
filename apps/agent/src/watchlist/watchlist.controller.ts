import { BadRequestException, Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { watchlistItemSchema, type WatchlistItem } from '@agent/contracts';
import { WatchlistService } from './watchlist.service';

@Controller('watchlist')
export class WatchlistController {
  constructor(private readonly watchlist: WatchlistService) {}

  @Get()
  list(): Promise<WatchlistItem[]> {
    return this.watchlist.list();
  }

  @Post()
  async add(@Body() body: unknown): Promise<WatchlistItem[]> {
    const parsed = watchlistItemSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.watchlist.add(parsed.data);
  }

  @Delete(':ticker')
  remove(@Param('ticker') ticker: string): Promise<WatchlistItem[]> {
    return this.watchlist.remove(ticker);
  }
}
