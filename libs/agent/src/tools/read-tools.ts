import { z } from 'zod';
import { DEFAULT_DROP_ALERT_PCT } from '@agent/core';
import { accountSchema } from '@agent/contracts';
import { LIMITS, squash, truncate } from '../text';
import { TOOL } from '../tool-names';
import type { ToolDefinition } from '../tool-registry';
import { quoteFacts, type QuoteFacts } from '../market-context';
import { attempt, data, fail } from '../tool-result';
import { numberSetting, SETTING_KEYS, withReauth, type ToolDeps } from './deps';

const DAY = 86_400_000;

/** Appended to search queries unless includeSent: the user's own mail is not an inbox item. */
export const EXCLUDE_SENT = '-in:sent -from:me';

/** Facts about a move, phrased so nothing suggests an alert or notification happened. */
export function quoteSummary(q: {
  symbol: string;
  price: number;
  change: number;
  changePct: number;
  previousClose: number;
  thresholdPct: number;
  crosses: boolean;
  stale?: boolean;
}): string {
  const dir = q.changePct < 0 ? 'down' : q.changePct > 0 ? 'up' : 'flat';
  const move =
    dir === 'flat'
      ? 'unchanged'
      : `${dir} ${Math.abs(q.changePct).toFixed(2)}% (${q.change > 0 ? '+' : ''}${q.change.toFixed(2)})`;
  const threshold = q.stale
    ? 'markets closed: this is the last session, old news, not a drop alert'
    : q.crosses
      ? `crosses the ${q.thresholdPct}% drop threshold`
      : `within the ${q.thresholdPct}% drop threshold`;
  return `${q.symbol} ${q.price} — ${move} vs previous close ${q.previousClose}; ${threshold}. Price check only: no alert or notification has been sent.`;
}

/** get_quote / get_quotes output for one ticker. */
function quoteOutput(f: QuoteFacts): Record<string, unknown> {
  if (!f.available) {
    return {
      symbol: f.symbol,
      available: false,
      onWatchlist: f.onWatchlist,
      reason: `No price for ${f.symbol}: ${f.reason}. Say it is unavailable; do not guess a price.`,
    };
  }
  return {
    symbol: f.symbol,
    available: true,
    price: f.price,
    change: f.change,
    changePct: f.changePct,
    previousClose: f.previousClose,
    dropThresholdPct: f.thresholdPct,
    crossesDropThreshold: f.crossesThreshold,
    stale: f.stale,
    onWatchlist: f.onWatchlist,
    summary: quoteSummary({
      symbol: f.symbol,
      price: f.price!,
      change: f.change!,
      changePct: f.changePct!,
      previousClose: f.previousClose!,
      thresholdPct: f.thresholdPct,
      crosses: f.crossesThreshold,
      stale: f.stale,
    }),
  };
}
const isoDate = (d: Date) => d.toISOString().slice(0, 10);

const account = accountSchema.describe('Mailbox: PERSONAL (private) or UNIVERSITY (studies)');
const symbol = z
  .string()
  .min(1)
  .max(12)
  .describe('Stock ticker symbol, e.g. "NVDA". Case-insensitive.');

/** read: no side effects. */
export function readTools(deps: ToolDeps): ToolDefinition<any>[] {
  const searchEmails: ToolDefinition<{
    account: typeof account;
    query: z.ZodString;
    max: z.ZodOptional<z.ZodNumber>;
    includeSent: z.ZodOptional<z.ZodBoolean>;
  }> = {
    name: TOOL.SEARCH_EMAILS,
    autonomy: 'read',
    description: [
      'Search one mailbox and list matching messages (metadata + a short snippet, never full bodies).',
      'Use it to find emails: unread mail, mail from a sender, mail about a topic or in a date range.',
      'Do NOT use it to read an email — call get_email with an id from these results.',
      'By default the user\'s own sent messages are excluded (the tool appends "-in:sent -from:me"): they are not inbox items. Set includeSent only when the user asks about mail they sent.',
      'Input: account, a Gmail query (e.g. "is:unread newer_than:1d", "from:lindqvist subject:report"), optional max, optional includeSent.',
      'Returns { messages: [{ id, threadId, date, from, subject, snippet }] }, newest first.',
    ].join('\n'),
    inputShape: {
      account,
      query: z
        .string()
        .min(1)
        .describe('Gmail search syntax, e.g. "is:unread newer_than:2d" or "from:prof@uni.edu"'),
      max: z
        .number()
        .int()
        .min(1)
        .max(10)
        .optional()
        .describe('How many messages to return (default 10, max 10)'),
      includeSent: z
        .boolean()
        .optional()
        .describe(
          'Include the user\'s own sent messages (default false). Only for "what did I send…"',
        ),
    },
    handler: ({ account, query, max, includeSent }) =>
      attempt(async () => {
        const q = includeSent ? query : `${query} ${EXCLUDE_SENT}`;
        const found = await withReauth(deps, () => deps.mail.search(account, q, max ?? 10));
        return data({
          messages: found.slice(0, 10).map((m) => ({
            id: m.id,
            threadId: m.threadId,
            date: isoDate(m.date),
            from: m.from,
            subject: m.subject,
            snippet: truncate(squash(m.snippet), 160),
          })),
        });
      }),
  };

  const getEmail: ToolDefinition<{ account: typeof account; id: z.ZodString }> = {
    name: TOOL.GET_EMAIL,
    autonomy: 'read',
    description: [
      'Read one email: headers plus the plain-text body.',
      'Use it after search_emails when the subject/snippet suggests the email matters (needs a reply, has a deadline).',
      'Do NOT use it to find emails or to skim many — search_emails is cheaper.',
      'Input: the account and a message id from search_emails.',
      'Returns { id, threadId, date, from, to, cc, subject, body } — body is plain text, cut at a configured limit (default 4000 characters) with a note when truncated.',
    ].join('\n'),
    inputShape: {
      account: account.describe('Mailbox the message is in (same as in search_emails)'),
      id: z.string().min(1).describe('Message id from search_emails'),
    },
    handler: ({ account, id }) =>
      attempt(async () => {
        const m = await withReauth(deps, () => deps.mail.get(account, id));
        return data({
          id: m.id,
          threadId: m.threadId,
          date: m.date.toISOString(),
          from: m.from,
          to: m.to,
          cc: m.cc,
          subject: m.subject,
          // The adapter already cut the body (GMAIL_BODY_MAX_CHARS) and marked the cut.
          body: squash(m.body),
        });
      }),
  };

  const thresholds = () =>
    Promise.all([
      deps.watchlist.list(),
      numberSetting(deps.settings, SETTING_KEYS.alertDropPctDefault, DEFAULT_DROP_ALERT_PCT),
    ]);

  const getQuote: ToolDefinition<{ symbol: typeof symbol }> = {
    name: TOOL.GET_QUOTE,
    autonomy: 'read',
    description: [
      "Latest price of one ticker, today's change, and whether the fall crosses the user's drop threshold.",
      'It reports facts only: calling it never sends an alert or notification (only notify_user does).',
      'Use it for "how is X doing" and follow-up questions about one stock.',
      'Do NOT use it for several tickers (get_quotes), for tickers already in a <market> block of this run, for news (get_company_news) or earnings dates (get_earnings).',
      'Input: a ticker symbol.',
      'Returns { symbol, available, price, change, changePct, previousClose, dropThresholdPct, crossesDropThreshold, stale, onWatchlist, summary }. crossesDropThreshold is true when the fall reaches the per-ticker threshold (or the default); never when stale (markets closed: the change is from the last session). available is false (with a reason, no price) when the market-data plan does not cover the symbol.',
    ].join('\n'),
    inputShape: { symbol },
    handler: ({ symbol }) =>
      attempt(async () => {
        const [items, defaultPct] = await thresholds();
        return data(quoteOutput(await quoteFacts(deps.market, symbol, items, defaultPct)));
      }),
  };

  const getQuotes: ToolDefinition<{ symbols: z.ZodArray<typeof symbol> }> = {
    name: TOOL.GET_QUOTES,
    autonomy: 'read',
    description: [
      'Latest prices of several tickers at once (e.g. "how is my watchlist doing"), with the same facts as get_quote.',
      'It reports facts only: it never sends an alert or notification.',
      'Use it instead of calling get_quote repeatedly.',
      'Do NOT use it for tickers already in a <market> block of this run.',
      'Input: up to 20 ticker symbols.',
      'Returns { quotes: [ same fields as get_quote ] } in the order given.',
    ].join('\n'),
    inputShape: {
      symbols: z.array(symbol).min(1).max(20).describe('Ticker symbols, e.g. ["NVDA", "AAPL"]'),
    },
    handler: ({ symbols }) =>
      attempt(async () => {
        const [items, defaultPct] = await thresholds();
        const quotes: Record<string, unknown>[] = [];
        // Sequential: the market-data plan is rate limited.
        for (const s of [...new Set(symbols.map((x) => x.toUpperCase()))]) {
          quotes.push(quoteOutput(await quoteFacts(deps.market, s, items, defaultPct)));
        }
        return data({ quotes });
      }),
  };

  const getCompanyNews: ToolDefinition<{
    symbol: typeof symbol;
    days: z.ZodOptional<z.ZodNumber>;
  }> = {
    name: TOOL.GET_COMPANY_NEWS,
    autonomy: 'read',
    description: [
      'Recent headlines for one company.',
      'Use it to explain a price move or a drop alert, or when the user asks what is happening with a company.',
      'Do NOT use it for prices (get_quote) or for broad market questions (delegate to the researcher).',
      'Input: a ticker and an optional look-back window in days.',
      'Returns { symbol, items: [{ date, source, headline, url }] } — at most 5, newest first, duplicates removed.',
    ].join('\n'),
    inputShape: {
      symbol,
      days: z
        .number()
        .int()
        .min(1)
        .max(14)
        .optional()
        .describe('Look-back window in days (default 2)'),
    },
    handler: ({ symbol, days }) =>
      attempt(async () => {
        const to = new Date();
        const ticker = symbol.toUpperCase();
        const news = await deps.market.getCompanyNews(
          ticker,
          new Date(to.getTime() - (days ?? 2) * DAY),
          to,
        );
        return data({
          symbol: ticker,
          items: news.slice(0, 5).map((n) => ({
            date: isoDate(n.publishedAt),
            source: n.source,
            headline: truncate(n.headline, 200),
            url: n.url,
          })),
        });
      }),
  };

  const getEarnings: ToolDefinition<{
    days: z.ZodOptional<z.ZodNumber>;
    symbols: z.ZodOptional<z.ZodArray<z.ZodString>>;
  }> = {
    name: TOOL.GET_EARNINGS,
    autonomy: 'read',
    description: [
      'Upcoming earnings reports in the next N days for the watchlist (or for the tickers you pass).',
      'Use it to mention earnings that could move watchlist stocks.',
      'Do NOT use it for past results or prices.',
      'Input: optional window in days and optional list of tickers (default: the watchlist).',
      `Returns { events: [{ date, symbol, epsEstimate, epsActual }] } — at most ${LIMITS.listItems}.`,
    ].join('\n'),
    inputShape: {
      days: z
        .number()
        .int()
        .min(1)
        .max(30)
        .optional()
        .describe('Look-ahead window in days (default 7)'),
      symbols: z
        .array(z.string())
        .max(LIMITS.listItems)
        .optional()
        .describe('Only these tickers; omit to use the watchlist'),
    },
    handler: ({ days, symbols }) =>
      attempt(async () => {
        const from = new Date();
        if (symbols && symbols.length === 0) {
          return fail('validation', 'symbols is an empty list', {
            retryable: true,
            next: 'Omit symbols to get all earnings, or pass at least one ticker.',
          });
        }
        const wanted =
          symbols?.map((s) => s.toUpperCase()) ??
          (await deps.watchlist.list()).map((i) => i.ticker.toUpperCase());
        if (wanted.length === 0) {
          return fail('validation', 'the watchlist is empty and no symbols were given', {
            retryable: true,
            next: 'Pass the tickers you want, or tell the user their watchlist is empty.',
          });
        }
        const events = await deps.market.getEarningsCalendar(
          from,
          new Date(from.getTime() + (days ?? 7) * DAY),
          wanted,
        );
        return data({
          events: events.slice(0, LIMITS.listItems).map((e) => ({
            date: isoDate(e.date),
            symbol: e.symbol,
            epsEstimate: e.epsEstimate,
            epsActual: e.epsActual,
          })),
        });
      }),
  };

  return [searchEmails, getEmail, getQuote, getQuotes, getCompanyNews, getEarnings];
}
