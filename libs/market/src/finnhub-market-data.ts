import { Injectable } from '@nestjs/common';
import { fetchJson, isUpstreamError, UpstreamError, type FetchJsonOptions } from '@agent/core';
import type { CompanyNewsItem, EarningsEvent, MarketData, Quote } from '@agent/core';

const API = 'https://finnhub.io/api/v1';
const SERVICE = 'Finnhub';
/** Headlines kept per symbol after de-duplication. */
export const NEWS_PER_SYMBOL = 5;

// --- Finnhub API shapes (only the fields we read) -------------------------------
interface QuoteResponse {
  c: number; // current price
  d: number | null; // change
  dp: number | null; // change percent
  pc: number; // previous close
  t: number; // unix seconds
}
interface NewsResponseItem {
  datetime: number;
  headline: string;
  source: string;
  url: string;
}
interface EarningsResponse {
  earningsCalendar?: Array<{
    date: string;
    symbol: string;
    epsEstimate: number | null;
    epsActual: number | null;
  }>;
}

const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** MARKET_DATA adapter backed by Finnhub. The key goes in the X-Finnhub-Token header. */
@Injectable()
export class FinnhubMarketData implements MarketData {
  private readonly http: FetchJsonOptions;

  constructor(
    private readonly apiKey: string,
    fetchFn?: typeof fetch,
  ) {
    this.http = { fetchFn };
  }

  async getQuote(symbol: string): Promise<Quote> {
    const ticker = symbol.toUpperCase();
    const q = await this.request<QuoteResponse>('/quote', { symbol: ticker });
    // Finnhub answers 200 with all zeros for an unknown symbol.
    if (!q.t || !q.c) {
      throw new UpstreamError(SERVICE, 'not_found', false, `no quote for symbol ${ticker}`);
    }
    return {
      symbol: ticker,
      current: q.c,
      previousClose: q.pc,
      change: q.d ?? q.c - q.pc,
      changePct: q.dp ?? (q.pc ? ((q.c - q.pc) / q.pc) * 100 : 0),
      at: new Date(q.t * 1000),
    };
  }

  async getCompanyNews(symbol: string, from: Date, to: Date): Promise<CompanyNewsItem[]> {
    const ticker = symbol.toUpperCase();
    const items = await this.request<NewsResponseItem[]>('/company-news', {
      symbol: ticker,
      from: ymd(from),
      to: ymd(to),
    });
    const seen = new Set<string>();
    return [...items]
      .sort((a, b) => b.datetime - a.datetime)
      .filter((n) => {
        // The same story often arrives from several feeds with small URL differences.
        const key = n.headline.trim().toLowerCase();
        if (!key || seen.has(key) || seen.has(n.url)) return false;
        seen.add(key);
        seen.add(n.url);
        return true;
      })
      .slice(0, NEWS_PER_SYMBOL)
      .map((n) => ({
        symbol: ticker,
        headline: n.headline.trim(),
        url: n.url,
        source: n.source,
        publishedAt: new Date(n.datetime * 1000),
      }));
  }

  async getEarningsCalendar(
    from: Date,
    to: Date,
    symbols?: readonly string[],
  ): Promise<EarningsEvent[]> {
    const range = { from: ymd(from), to: ymd(to) };
    const responses = symbols?.length
      ? await Promise.all(
          [...new Set(symbols.map((s) => s.toUpperCase()))].map((symbol) =>
            this.request<EarningsResponse>('/calendar/earnings', { ...range, symbol }),
          ),
        )
      : [await this.request<EarningsResponse>('/calendar/earnings', range)];
    return responses
      .flatMap((r) => r.earningsCalendar ?? [])
      .map((e) => ({
        symbol: e.symbol,
        date: new Date(`${e.date}T00:00:00Z`),
        epsEstimate: e.epsEstimate ?? null,
        epsActual: e.epsActual ?? null,
      }))
      .sort((a, b) => a.date.getTime() - b.date.getTime());
  }

  private async request<T>(path: string, params: Record<string, string>): Promise<T> {
    const url = `${API}${path}?${new URLSearchParams(params)}`;
    try {
      return await fetchJson<T>(
        SERVICE,
        url,
        { headers: { 'X-Finnhub-Token': this.apiKey } },
        this.http,
      );
    } catch (err) {
      // Finnhub: 401 = bad key; 403 = the plan has no access to this symbol/endpoint
      // (seen live for an unknown ticker). Re-authorising would not help.
      if (isUpstreamError(err) && err.status === 403) {
        const what = params.symbol ? `symbol ${params.symbol}` : 'this data';
        throw new UpstreamError(
          SERVICE,
          'upstream',
          false,
          `Finnhub has no access to ${what} on the current plan (HTTP 403; unknown, non-US or premium)`,
          403,
        );
      }
      throw err;
    }
  }
}
