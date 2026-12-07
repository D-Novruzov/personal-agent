export interface Quote {
  symbol: string;
  current: number;
  previousClose: number;
  /** Absolute change vs previous close. */
  change: number;
  changePct: number;
  at: Date;
}

export interface CompanyNewsItem {
  symbol: string;
  headline: string;
  url: string;
  source: string;
  publishedAt: Date;
}

export interface EarningsEvent {
  symbol: string;
  date: Date;
  epsEstimate: number | null;
  epsActual: number | null;
}

/** A point-in-time view of a watched ticker, evaluated by {@link AlertRule}. */
export interface MarketSnapshot {
  symbol: string;
  current: number;
  previousClose: number;
  changePct: number;
  at: Date;
}

/** READ-only market data port (MARKET_DATA). Implemented by FinnhubMarketData. */
export interface MarketData {
  getQuote(symbol: string): Promise<Quote>;
  getCompanyNews(symbol: string, from: Date, to: Date): Promise<CompanyNewsItem[]>;
  /** Earnings in [from, to]; only these symbols when given, otherwise all. */
  getEarningsCalendar(from: Date, to: Date, symbols?: readonly string[]): Promise<EarningsEvent[]>;
}
