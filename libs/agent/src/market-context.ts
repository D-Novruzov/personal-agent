import {
  DropAlertRule,
  isQuoteStale,
  isUpstreamError,
  usMarketSession,
  type MarketData,
  type WatchlistItem,
} from '@agent/core';

/** Facts about one ticker, computed in code (never by the model). */
export interface QuoteFacts {
  symbol: string;
  available: boolean;
  /** Why there is no price (plan does not cover it, or the request failed). */
  reason?: string;
  price?: number;
  change?: number;
  changePct?: number;
  previousClose?: number;
  /** Quote time (ISO). */
  at?: string;
  thresholdPct: number;
  /** The fall reaches the threshold (DropAlertRule). Never true when stale. */
  crossesThreshold: boolean;
  /** Markets closed today, or the quote is older than the last session: old news. */
  stale: boolean;
  onWatchlist: boolean;
}

/** One quote through the MARKET_DATA port, with the drop rule and staleness applied. */
export async function quoteFacts(
  market: MarketData,
  symbol: string,
  watchlist: readonly WatchlistItem[],
  defaultPct: number,
  now: Date = new Date(),
): Promise<QuoteFacts> {
  const ticker = symbol.toUpperCase();
  const item = watchlist.find((i) => i.ticker.toUpperCase() === ticker);
  const rule = DropAlertRule.forItem(item ?? { dropAlertPct: null }, defaultPct);
  const base = { symbol: ticker, thresholdPct: rule.thresholdPct, onWatchlist: Boolean(item) };
  let quote;
  try {
    quote = await market.getQuote(ticker);
  } catch (err) {
    // Plan-restricted symbols (Finnhub 403) are a fact to report, not a failed run.
    if (isUpstreamError(err) && err.status === 403) {
      return {
        ...base,
        available: false,
        reason: 'not covered by the market-data plan (Finnhub free)',
        crossesThreshold: false,
        stale: false,
      };
    }
    throw err;
  }
  const stale = isQuoteStale(quote.at, now);
  return {
    ...base,
    available: true,
    price: quote.current,
    change: Number(quote.change.toFixed(2)),
    changePct: Number(quote.changePct.toFixed(2)),
    previousClose: quote.previousClose,
    at: quote.at.toISOString(),
    crossesThreshold: !stale && rule.isSatisfiedBy(quote),
    stale,
  };
}

export interface MarketContext {
  asOf: string;
  /** False on weekends and US market holidays. */
  marketsOpenToday: boolean;
  /** New York date of the last session that has opened. */
  lastSession: string;
  rows: QuoteFacts[];
  /** Tickers whose fall crosses their threshold (fresh quotes only). */
  crossings: QuoteFacts[];
}

export interface PrefetchOptions {
  now?: Date;
  /** Pause between quote requests (Finnhub free: 60/min). Default 250 ms. */
  minIntervalMs?: number;
}

/**
 * Pre-fetch: quotes for the whole watchlist, sequentially, before the agent
 * runs. Drop-alert decisions are made here, deterministically; the agent only
 * explains them. A failing ticker is listed as unavailable, never fatal.
 */
export async function prefetchMarket(
  market: MarketData,
  watchlist: readonly WatchlistItem[],
  defaultPct: number,
  opts: PrefetchOptions = {},
): Promise<MarketContext> {
  const now = opts.now ?? new Date();
  const pause = opts.minIntervalMs ?? 250;
  const rows: QuoteFacts[] = [];
  for (const [i, item] of watchlist.entries()) {
    if (i > 0 && pause > 0) await new Promise((r) => setTimeout(r, pause));
    try {
      rows.push(await quoteFacts(market, item.ticker, watchlist, defaultPct, now));
    } catch (err) {
      const rule = DropAlertRule.forItem(item, defaultPct);
      rows.push({
        symbol: item.ticker.toUpperCase(),
        available: false,
        reason: `request failed: ${err instanceof Error ? err.message : String(err)}`.slice(0, 120),
        thresholdPct: rule.thresholdPct,
        crossesThreshold: false,
        stale: false,
        onWatchlist: true,
      });
    }
  }
  const session = usMarketSession(now);
  return {
    asOf: now.toISOString(),
    marketsOpenToday: session.tradingDay,
    lastSession: session.lastSession,
    rows,
    crossings: rows.filter((r) => r.crossesThreshold),
  };
}

const pct = (n: number) => `${n > 0 ? '+' : ''}${n.toFixed(2)}%`;

/** The <market> block body for task prompts. */
export function renderMarket(ctx: MarketContext): string {
  if (ctx.rows.length === 0) return '- (watchlist empty)';
  const header = ctx.marketsOpenToday
    ? `Quotes fetched ${ctx.asOf}; last US session: ${ctx.lastSession}.`
    : `Markets closed today (weekend or US market holiday). Quotes are from the last session (${ctx.lastSession}): old news, no drop alerts. Say "markets closed".`;
  const lines = ctx.rows.map((r) => {
    if (!r.available) return `- ${r.symbol}: unavailable (${r.reason})`;
    const flags = [
      `threshold ${r.thresholdPct}%`,
      `crossesThreshold ${r.crossesThreshold ? 'yes' : 'no'}`,
      ...(r.stale ? ['stale'] : []),
    ];
    return `- ${r.symbol}: ${r.price} ${pct(r.changePct ?? 0)} (${flags.join(', ')})`;
  });
  return [header, ...lines].join('\n');
}
