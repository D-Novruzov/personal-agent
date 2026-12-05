import { Injectable } from '@nestjs/common';
import type {
  CompanyNewsItem,
  EarningsEvent,
  MarketDataProvider,
  Quote,
} from '@agent/core';

/**
 * Finnhub implementation of the MarketDataProvider port. Uses FINNHUB_API_KEY.
 *
 * Stub for M1: wiring only, implementation lands in a later milestone.
 */
@Injectable()
export class FinnhubMarketDataProvider implements MarketDataProvider {
  async getQuote(_symbol: string): Promise<Quote> {
    throw new Error('TODO: implement Finnhub quote lookup');
  }

  async getCompanyNews(_symbol: string, _from: Date, _to: Date): Promise<CompanyNewsItem[]> {
    throw new Error('TODO: implement Finnhub company news lookup');
  }

  async getEarningsCalendar(_from: Date, _to: Date): Promise<EarningsEvent[]> {
    throw new Error('TODO: implement Finnhub earnings calendar lookup');
  }
}
