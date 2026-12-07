import { describe, expect, it } from 'vitest';
import { upstreamErrorForStatus } from '@agent/core';
import type { Deadline, MailMessageSummary, NewDeadline, Quote, WatchlistItem } from '@agent/core';
import { TOOL, type ToolName } from '../tool-names';
import { invokeTool } from '../tool-registry';
import type { ToolResult } from '../tool-result';
import { createToolRegistry, type ToolDeps } from './index';
import { EXCLUDE_SENT } from './read-tools';

const quote = (symbol: string, changePct: number): Quote => ({
  symbol,
  current: 100,
  previousClose: 100 / (1 + changePct / 100),
  change: -6.5,
  changePct,
  at: new Date(),
});

function setup(overrides: Partial<ToolDeps> = {}) {
  const queries: string[] = [];
  const notified: string[] = [];
  const deadlines: Deadline[] = [];
  const sent = new Set<string>();
  const deps = {
    mail: {
      search: async (_a: unknown, q: string): Promise<MailMessageSummary[]> => {
        queries.push(q);
        return [];
      },
      get: async () => {
        throw new Error('unused');
      },
    },
    market: {
      getQuote: async (s: string) => {
        if (s === 'SMH') throw upstreamErrorForStatus('Finnhub', 403, 'no access');
        return quote(s, -7);
      },
      getCompanyNews: async () => [],
      getEarningsCalendar: async () => [],
    },
    watchlist: {
      list: async (): Promise<WatchlistItem[]> => [
        { ticker: 'NVDA', dropAlertPct: null, addedAt: new Date() },
      ],
    },
    settings: { get: async () => null, all: async () => [] },
    deadlines: {
      findBySourceMsgId: async (id: string) => deadlines.find((d) => d.sourceMsgId === id) ?? null,
      listOpen: async () => deadlines,
      create: async (d: NewDeadline) => {
        const row = { ...d, id: `d${deadlines.length + 1}`, status: 'OPEN' } as Deadline;
        deadlines.push(row);
        return row;
      },
    },
    notifier: {
      notify: async (n: { title: string }) => {
        notified.push(n.title);
        return { delivered: 2, subscriptions: 2 };
      },
    },
    alertsSent: {
      sentOn: async (keys: readonly string[], date: string) =>
        keys.filter((k) => sent.has(`${date}|${k}`)),
      record: async (keys: readonly string[], date: string) =>
        keys.forEach((k) => sent.add(`${date}|${k}`)),
    },
    timeZone: 'Asia/Tbilisi',
    ...overrides,
  } as unknown as ToolDeps;
  const registry = createToolRegistry(deps);
  const call = (name: ToolName, args: object) =>
    registry.get(name)!.handler(args as never, { mode: 'chat' }) as Promise<ToolResult>;
  return { call, queries, notified, deadlines, sent, registry };
}

const text = (r: ToolResult) => r.content[0]!.text;

describe('get_quote reports facts only', () => {
  it('says the fall crosses the threshold, and that nothing was sent', async () => {
    const r = await setup().call(TOOL.GET_QUOTE, { symbol: 'nvda' });
    expect(r.structuredContent).toMatchObject({
      symbol: 'NVDA',
      available: true,
      changePct: -7,
      dropThresholdPct: 5,
      crossesDropThreshold: true,
    });
    const summary = String(r.structuredContent!.summary);
    expect(summary).toMatch(/down 7\.00%.*crosses the 5% drop threshold/);
    expect(summary).toMatch(/no alert or notification has been sent/);
    expect(JSON.stringify(r.structuredContent)).not.toMatch(/fired|"dropAlert"/);
  });

  it('a plan-restricted symbol (Finnhub 403) is reported as unavailable, not an error', async () => {
    const r = await setup().call(TOOL.GET_QUOTE, { symbol: 'SMH' });
    expect(r.isError).toBeUndefined();
    expect(r.structuredContent).toMatchObject({ symbol: 'SMH', available: false });
    expect(String(r.structuredContent!.reason)).toMatch(/not covered by the market-data plan/);
  });
});

describe("search_emails leaves out the user's own sent mail by default", () => {
  it('appends the exclusion unless includeSent', async () => {
    const s = setup();
    await s.call(TOOL.SEARCH_EMAILS, { account: 'UNIVERSITY', query: 'newer_than:2d' });
    await s.call(TOOL.SEARCH_EMAILS, {
      account: 'UNIVERSITY',
      query: 'newer_than:2d',
      includeSent: true,
    });
    expect(s.queries).toEqual([`newer_than:2d ${EXCLUDE_SENT}`, 'newer_than:2d']);
    expect(EXCLUDE_SENT).toBe('-in:sent -from:me');
  });
});

describe('notify_user says where the notification really went', () => {
  const args = {
    title: 'NVDA -7%',
    body: 'Crossed 5%.',
    about: [{ kind: 'drop', subject: 'NVDA' }],
  };

  it('reports the number of devices the push reached', async () => {
    const s = setup();
    const r = await s.call(TOOL.NOTIFY_USER, args);
    expect(text(r)).toBe('Notification "NVDA -7%" sent to 2 device(s).');
    expect(s.notified).toEqual(['NVDA -7%']);
  });

  it('no subscribed device: says so, and does not count it as notified today', async () => {
    const screens: unknown[] = [];
    const s = setup({
      notifier: {
        notify: async (n: { screen?: string }) => {
          screens.push(n.screen);
          return { delivered: 0, subscriptions: 0 };
        },
      },
    } as never);
    const r = await s.call(TOOL.NOTIFY_USER, args);
    expect(text(r)).toBe('Notification "NVDA -7%" was not delivered: no devices subscribed.');
    expect(s.sent.size).toBe(0);
    expect(screens).toEqual(['brief']);
  });
});

describe('notify_user sends one notification per item per local day (AlertSent)', () => {
  const drop = {
    title: 'NVDA -7%',
    body: 'Crossed 5%.',
    about: [{ kind: 'drop', subject: 'nvda' }],
  };

  it('a repeat for the same item the same day sends nothing and says so', async () => {
    const s = setup();
    await s.call(TOOL.NOTIFY_USER, drop);
    const again = await s.call(TOOL.NOTIFY_USER, { ...drop, title: 'NVDA again' });
    expect(text(again)).toBe('Already notified today about drop:NVDA; nothing was sent this time.');
    expect(again.isError).toBeUndefined();
    expect(s.notified).toEqual(['NVDA -7%']);
    expect([...s.sent]).toEqual([expect.stringMatching(/^\d{4}-\d{2}-\d{2}\|drop:NVDA$/)]);
  });

  it('sends when at least one covered item is new, and records only the new ones', async () => {
    const s = setup();
    await s.call(TOOL.NOTIFY_USER, drop);
    const r = await s.call(TOOL.NOTIFY_USER, {
      title: 'Deadline',
      body: 'Report due.',
      about: [
        { kind: 'drop', subject: 'NVDA' },
        { kind: 'overdue', subject: 'd-1' },
      ],
    });
    expect(text(r)).toMatch(/sent to 2 device\(s\)\. Already notified earlier today: drop:NVDA\./);
    expect(s.notified).toEqual(['NVDA -7%', 'Deadline']);
    expect(s.sent.size).toBe(2);
  });
});

describe('dry run (invokeTool)', () => {
  it('write tools only describe what they would do; read tools run', async () => {
    const s = setup();
    const ctx = { mode: 'scheduled' as const, dryRun: true };
    const args = { title: 'OM — Quiz 10', dueAt: '2026-12-08T20:00:00+04:00' };
    const r = await invokeTool(s.registry.get(TOOL.ADD_DEADLINE)!, args, ctx);
    expect(text(r)).toBe(
      `DRY RUN: would call add_deadline with ${JSON.stringify(args)}. Nothing was written, sent or notified.`,
    );
    expect(s.deadlines).toHaveLength(0);

    for (const name of [
      TOOL.NOTIFY_USER,
      TOOL.UPDATE_WATCHLIST,
      TOOL.REMEMBER,
      TOOL.SAVE_BRIEF,
      TOOL.SEND_EMAIL,
    ]) {
      const out = await invokeTool(s.registry.get(name)!, {}, ctx);
      expect(text(out)).toMatch(/^DRY RUN: would call /);
    }
    expect(s.notified).toEqual([]);

    const quote = await invokeTool(s.registry.get(TOOL.GET_QUOTE)!, { symbol: 'NVDA' }, ctx);
    expect(quote.structuredContent).toMatchObject({ symbol: 'NVDA', available: true });
  });
});

describe('add_deadline note', () => {
  it('stores an uncertainty note', async () => {
    const s = setup();
    const r = await s.call(TOOL.ADD_DEADLINE, {
      title: 'OR — Quiz 5',
      dueAt: '2026-12-08T20:00:00+04:00',
      note: 'time uncertain: 18:00 vs 20:00',
    });
    expect(r.structuredContent).toMatchObject({
      created: true,
      note: 'time uncertain: 18:00 vs 20:00',
    });
    expect(s.deadlines[0]!.note).toBe('time uncertain: 18:00 vs 20:00');
  });
});

describe('add_deadline', () => {
  it('does not add the same title on the same day twice, even without a source email', async () => {
    const s = setup();
    const args = { title: 'OM — Quiz 10', dueAt: '2026-12-08T20:00:00+04:00' };
    const first = await s.call(TOOL.ADD_DEADLINE, args);
    const again = await s.call(TOOL.ADD_DEADLINE, {
      ...args,
      title: ' om — quiz 10 ',
      dueAt: '2026-12-08T09:00:00+04:00',
    });
    expect(first.structuredContent).toMatchObject({ created: true });
    expect(again.structuredContent).toMatchObject({ created: false });
    expect(s.deadlines).toHaveLength(1);
  });
});
