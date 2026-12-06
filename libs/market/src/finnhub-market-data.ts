import { Injectable } from '@nestjs/common';
import type { CompanyNewsItem, EarningsEvent, MarketData, Quote } from '@agent/core';

/** MARKET_DATA adapter backed by Finnhub (FINNHUB_API_KEY). */
@Injectable()
export class FinnhubMarketData implements MarketData {
  constructor(private readonly apiKey: string) {}

  async getQuote(_symbol: string): Promise<Quote> {
    // TODO: GET https://finnhub.io/api/v1/quote?symbol=… (X-Finnhub-Token header: this.apiKey)
    throw new Error('TODO: FinnhubMarketData.getQuote not implemented');
  }

  async getCompanyNews(_symbol: string, _from: Date, _to: Date): Promise<CompanyNewsItem[]> {
    throw new Error('TODO: FinnhubMarketData.getCompanyNews not implemented');
  }

  async getEarningsCalendar(_from: Date, _to: Date): Promise<EarningsEvent[]> {
    throw new Error('TODO: FinnhubMarketData.getEarningsCalendar not implemented');
  }
}
