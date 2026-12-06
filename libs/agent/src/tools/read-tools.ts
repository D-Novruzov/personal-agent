import { z } from 'zod';
import { DEFAULT_DROP_ALERT_PCT, DropAlertRule } from '@agent/core';
import { accountSchema } from '@agent/contracts';
import { LIMITS, squash, truncate } from '../text';
import type { ToolDefinition } from '../tool-registry';
import { numberSetting, SETTING_KEYS, withReauth, type ToolDeps } from './deps';

const day = 86_400_000;
const iso = (d: Date) => d.toISOString().slice(0, 10);

export function readTools(deps: ToolDeps): ToolDefinition<any>[] {
  const searchEmails: ToolDefinition<{
    account: typeof accountSchema;
    query: z.ZodString;
    max: z.ZodOptional<z.ZodNumber>;
  }> = {
    name: 'search_emails',
    description:
      'Search one Gmail account (Gmail query syntax, e.g. "is:unread newer_than:1d"). Returns one line per message: id, date, from, subject, snippet.',
    autonomy: 'read',
    inputShape: {
      account: accountSchema,
      query: z.string().min(1),
      max: z.number().int().min(1).max(LIMITS.listItems).optional(),
    },
    handler: async ({ account, query, max }) => {
      const found = await withReauth(deps, () => deps.mail.search(account, query, max ?? 10));
      if (found.length === 0) return 'No messages found.';
      return found
        .slice(0, LIMITS.listItems)
        .map(
          (m) =>
            `${m.id} | ${iso(m.date)} | ${m.from} | ${m.subject} | ${truncate(squash(m.snippet), 160)}`,
        )
        .join('\n');
    },
  };

  const getEmail: ToolDefinition<{ account: typeof accountSchema; id: z.ZodString }> = {
    name: 'get_email',
    description: `Fetch one email by id. The body is plain text, trimmed to ${LIMITS.emailBody} chars.`,
    autonomy: 'read',
    inputShape: { account: accountSchema, id: z.string().min(1) },
    handler: async ({ account, id }) => {
      const m = await withReauth(deps, () => deps.mail.get(account, id));
      return [
        `id: ${m.id} (thread ${m.threadId})`,
        `date: ${m.date.toISOString()}`,
        `from: ${m.from}`,
        `to: ${m.to.join(', ')}`,
        m.cc.length ? `cc: ${m.cc.join(', ')}` : null,
        `subject: ${m.subject}`,
        '',
        truncate(squash(m.body), LIMITS.emailBody),
      ]
        .filter((l) => l !== null)
        .join('\n');
    },
  };

  const getQuote: ToolDefinition<{ symbol: z.ZodString }> = {
    name: 'get_quote',
    description:
      "Latest quote for a ticker, with today's % change and whether it breaches the user's drop alert threshold (per-ticker override, else the default).",
    autonomy: 'read',
    inputShape: { symbol: z.string().min(1).max(12) },
    handler: async ({ symbol }) => {
      const ticker = symbol.toUpperCase();
      const [quote, items, defaultPct] = await Promise.all([
        deps.market.getQuote(ticker),
        deps.watchlist.list(),
        numberSetting(deps.settings, SETTING_KEYS.alertDropPctDefault, DEFAULT_DROP_ALERT_PCT),
      ]);
      const item = items.find((i) => i.ticker === ticker);
      const rule = DropAlertRule.forItem(item ?? { dropAlertPct: null }, defaultPct);
      return JSON.stringify({
        symbol: ticker,
        price: quote.current,
        previousClose: quote.previousClose,
        changePct: Number(quote.changePct.toFixed(2)),
        dropAlertThresholdPct: rule.thresholdPct,
        dropAlert: rule.isSatisfiedBy(quote),
        onWatchlist: Boolean(item),
      });
    },
  };

  const getCompanyNews: ToolDefinition<{ symbol: z.ZodString; days: z.ZodOptional<z.ZodNumber> }> =
    {
      name: 'get_company_news',
      description: 'Recent headlines for a ticker (default last 2 days). One line per item.',
      autonomy: 'read',
      inputShape: {
        symbol: z.string().min(1).max(12),
        days: z.number().int().min(1).max(14).optional(),
      },
      handler: async ({ symbol, days }) => {
        const to = new Date();
        const news = await deps.market.getCompanyNews(
          symbol.toUpperCase(),
          new Date(to.getTime() - (days ?? 2) * day),
          to,
        );
        if (news.length === 0) return 'No news.';
        return news
          .slice(0, 8)
          .map(
            (n) => `${iso(n.publishedAt)} | ${n.source} | ${truncate(n.headline, 200)} | ${n.url}`,
          )
          .join('\n');
      },
    };

  const getEarnings: ToolDefinition<{
    days: z.ZodOptional<z.ZodNumber>;
    symbols: z.ZodOptional<z.ZodArray<z.ZodString>>;
  }> = {
    name: 'get_earnings',
    description:
      'Upcoming earnings in the next N days (default 7), optionally filtered to symbols.',
    autonomy: 'read',
    inputShape: {
      days: z.number().int().min(1).max(30).optional(),
      symbols: z.array(z.string()).max(LIMITS.listItems).optional(),
    },
    handler: async ({ days, symbols }) => {
      const from = new Date();
      const events = await deps.market.getEarningsCalendar(
        from,
        new Date(from.getTime() + (days ?? 7) * day),
      );
      const wanted = symbols?.map((s) => s.toUpperCase());
      const rows = events.filter((e) => !wanted || wanted.includes(e.symbol));
      if (rows.length === 0) return 'No earnings in range.';
      return rows
        .slice(0, LIMITS.listItems)
        .map(
          (e) =>
            `${iso(e.date)} | ${e.symbol} | est ${e.epsEstimate ?? '?'} | act ${e.epsActual ?? '-'}`,
        )
        .join('\n');
    },
  };

  return [searchEmails, getEmail, getQuote, getCompanyNews, getEarnings];
}
