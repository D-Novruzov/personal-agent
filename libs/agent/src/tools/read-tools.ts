import { z } from 'zod';
import { DEFAULT_DROP_ALERT_PCT, DropAlertRule } from '@agent/core';
import { accountSchema } from '@agent/contracts';
import { LIMITS, squash, truncate } from '../text';
import { TOOL } from '../tool-names';
import type { ToolDefinition } from '../tool-registry';
import { attempt, data, fail } from '../tool-result';
import { numberSetting, SETTING_KEYS, withReauth, type ToolDeps } from './deps';

const DAY = 86_400_000;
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
  }> = {
    name: TOOL.SEARCH_EMAILS,
    autonomy: 'read',
    description: [
      'Search one mailbox and list matching messages (metadata + a short snippet, never full bodies).',
      'Use it to find emails: unread mail, mail from a sender, mail about a topic or in a date range.',
      'Do NOT use it to read an email — call get_email with an id from these results.',
      'Input: account, a Gmail query (e.g. "is:unread newer_than:1d", "from:lindqvist subject:report"), optional max.',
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
    },
    handler: ({ account, query, max }) =>
      attempt(async () => {
        const found = await withReauth(deps, () => deps.mail.search(account, query, max ?? 10));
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

  const getQuote: ToolDefinition<{ symbol: typeof symbol }> = {
    name: TOOL.GET_QUOTE,
    autonomy: 'read',
    description: [
      "Latest price of one ticker, today's % change, and whether the user's drop alert fired.",
      'Use it for "how is X doing", for watchlist checks and for alert runs.',
      'Do NOT use it for news or reasons behind a move (get_company_news) or for earnings dates (get_earnings).',
      'Input: a ticker symbol.',
      'Returns { symbol, price, change, changePct, previousClose, dropAlertThresholdPct, dropAlert, onWatchlist }. dropAlert is true when the fall reaches the per-ticker threshold (or the default).',
    ].join('\n'),
    inputShape: { symbol },
    handler: ({ symbol }) =>
      attempt(async () => {
        const ticker = symbol.toUpperCase();
        const [quote, items, defaultPct] = await Promise.all([
          deps.market.getQuote(ticker),
          deps.watchlist.list(),
          numberSetting(deps.settings, SETTING_KEYS.alertDropPctDefault, DEFAULT_DROP_ALERT_PCT),
        ]);
        const item = items.find((i) => i.ticker === ticker);
        const rule = DropAlertRule.forItem(item ?? { dropAlertPct: null }, defaultPct);
        return data({
          symbol: ticker,
          price: quote.current,
          change: Number(quote.change.toFixed(2)),
          previousClose: quote.previousClose,
          changePct: Number(quote.changePct.toFixed(2)),
          dropAlertThresholdPct: rule.thresholdPct,
          dropAlert: rule.isSatisfiedBy(quote),
          onWatchlist: Boolean(item),
        });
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

  return [searchEmails, getEmail, getQuote, getCompanyNews, getEarnings];
}
