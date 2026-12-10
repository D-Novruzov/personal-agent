// Fixture-backed fakes for evals (house style: hand-written, no mocking library).
// The agent runs for real — real prompts, skills, hooks and tools — but every
// port behind the tools reads from the case's fixtures instead of Gmail/Finnhub/Postgres.
import {
  UpstreamError,
  type AccountKind,
  type Action,
  type ActionRepository,
  type AlertSentRepository,
  type ActionStatus,
  type Brief,
  type BriefRepository,
  type CompanyNewsItem,
  type Deadline,
  type DeadlineRepository,
  type DeadlineStatus,
  type EarningsEvent,
  type JobRun,
  type JobRunRepository,
  type MailMessage,
  type MailMessageSummary,
  type MailReader,
  type MailSender,
  type MarketData,
  type NewAction,
  type NewDeadline,
  type NewWatchlistItem,
  type Quote,
  type Setting,
  type SettingsRepository,
  type Topic,
  type TopicRepository,
  type WatchlistItem,
  type WatchlistRepository,
} from '@agent/core';
import type { Notification, Notifier, NotifyResult } from '@agent/core';

const DAY = 86_400_000;

export interface EmailFixture {
  id: string;
  account: AccountKind;
  from: string;
  to: string[];
  subject: string;
  body: string;
  /** Days before "now" the email was received (0 = today). */
  daysAgo: number;
  /** HH:MM local time of day the email was sent (default 09:00). */
  time?: string;
  /** The user's own sent message. */
  sent?: boolean;
}

export interface Fixtures {
  watchlist?: Array<{ ticker: string; dropAlertPct?: number | null }>;
  settings?: Record<string, unknown>;
  /** `daysOld`: quote from N days ago (e.g. a weekend). Default: now. */
  quotes?: Record<string, { price: number; changePct: number; daysOld?: number }>;
  news?: Record<string, Array<{ headline: string; source?: string }>>;
  emails?: EmailFixture[];
}

const emailDate = (e: EmailFixture, now: Date) => {
  const [h, m] = (e.time ?? '09:00').split(':').map(Number);
  const d = new Date(now.getTime() - e.daysAgo * DAY);
  d.setHours(h ?? 9, m ?? 0, 0, 0);
  return d;
};

/** Gmail stand-in: honours the sent-mail exclusion the search tool appends, ignores other terms. */
export class FixtureMailReader implements MailReader {
  readonly queries: string[] = [];
  constructor(
    private readonly emails: EmailFixture[],
    private readonly now: Date,
  ) {}

  async search(account: AccountKind, query: string, max = 10): Promise<MailMessageSummary[]> {
    this.queries.push(query);
    const excludeSent = /-in:sent|-from:me/.test(query);
    return this.emails
      .filter((e) => e.account === account && !(excludeSent && e.sent))
      .sort((a, b) => a.daysAgo - b.daysAgo)
      .slice(0, max)
      .map((e) => ({
        id: e.id,
        threadId: e.id,
        from: e.from,
        subject: e.subject,
        date: emailDate(e, this.now),
        snippet: e.body.slice(0, 120),
      }));
  }

  async get(account: AccountKind, id: string): Promise<MailMessage> {
    const e = this.emails.find((x) => x.id === id && x.account === account);
    if (!e)
      throw new UpstreamError('Gmail', 'not_found', false, `Gmail HTTP 404: no message ${id}`, 404);
    return {
      id: e.id,
      threadId: e.id,
      from: e.from,
      to: e.to,
      cc: [],
      subject: e.subject,
      date: emailDate(e, this.now),
      snippet: e.body.slice(0, 120),
      body: e.body,
    };
  }
}

export class FixtureMarketData implements MarketData {
  constructor(private readonly f: Fixtures) {}

  async getQuote(symbol: string): Promise<Quote> {
    const q = this.f.quotes?.[symbol.toUpperCase()];
    if (!q) throw new UpstreamError('Finnhub', 'upstream', false, 'Finnhub HTTP 403', 403);
    const previousClose = Number((q.price / (1 + q.changePct / 100)).toFixed(2));
    return {
      symbol: symbol.toUpperCase(),
      current: q.price,
      previousClose,
      change: Number((q.price - previousClose).toFixed(2)),
      changePct: q.changePct,
      at: new Date(Date.now() - (q.daysOld ?? 0) * DAY),
    };
  }

  async getCompanyNews(symbol: string): Promise<CompanyNewsItem[]> {
    return (this.f.news?.[symbol.toUpperCase()] ?? []).map((n, i) => ({
      symbol: symbol.toUpperCase(),
      headline: n.headline,
      source: n.source ?? 'Example Wire',
      url: `https://news.example/${symbol}/${i}`,
      publishedAt: new Date(),
    }));
  }

  async getEarningsCalendar(): Promise<EarningsEvent[]> {
    return [];
  }
}

export class NoSend implements MailSender {
  canSend() {
    return true;
  }
  async send(): Promise<{ id: string }> {
    throw new Error('send_email is not available in evals');
  }
}

export class MemoryDeadlines implements DeadlineRepository {
  readonly rows: Deadline[] = [];
  async create(d: NewDeadline): Promise<Deadline> {
    const row: Deadline = {
      id: `d${this.rows.length + 1}`,
      title: d.title,
      dueAt: d.dueAt,
      source: d.source,
      account: d.account ?? null,
      sourceMsgId: d.sourceMsgId ?? null,
      status: 'OPEN',
      note: d.note ?? null,
    };
    this.rows.push(row);
    return row;
  }
  async findById(id: string) {
    return this.rows.find((d) => d.id === id) ?? null;
  }
  async findBySourceMsgId(id: string) {
    return this.rows.find((d) => d.sourceMsgId === id) ?? null;
  }
  async listOpen() {
    return this.rows.filter((d) => d.status === 'OPEN');
  }
  async listAll() {
    return [...this.rows];
  }
  async updateStatus(id: string, status: DeadlineStatus) {
    const row = this.rows.find((d) => d.id === id)!;
    row.status = status;
    return row;
  }
}

export class MemoryWatchlist implements WatchlistRepository {
  constructor(private readonly items: WatchlistItem[]) {}
  async list() {
    return [...this.items];
  }
  async add(item: NewWatchlistItem) {
    const row = {
      ticker: item.ticker,
      dropAlertPct: item.dropAlertPct ?? null,
      addedAt: new Date(),
    };
    this.items.push(row);
    return row;
  }
  async remove(ticker: string) {
    const i = this.items.findIndex((x) => x.ticker === ticker);
    if (i >= 0) this.items.splice(i, 1);
  }
}

export class MemorySettings implements SettingsRepository {
  private readonly rows = new Map<string, Setting>();
  constructor(initial: Record<string, unknown> = {}) {
    for (const [k, v] of Object.entries(initial)) void this.set(k, v);
  }
  async get(key: string) {
    return this.rows.get(key) ?? null;
  }
  async set(key: string, value: unknown) {
    const row = { key, value, updatedAt: new Date() };
    this.rows.set(key, row);
    return row;
  }
  async all() {
    return [...this.rows.values()];
  }
}

export class MemoryActions implements ActionRepository {
  readonly rows: Action[] = [];
  async create(a: NewAction): Promise<Action> {
    const row: Action = {
      id: `a${this.rows.length + 1}`,
      ...a,
      status: 'PENDING',
      error: null,
      sentMessageId: null,
      createdAt: new Date(),
      decidedAt: null,
    };
    this.rows.push(row);
    return row;
  }
  async findById(id: string) {
    return this.rows.find((a) => a.id === id) ?? null;
  }
  async listByStatus(status: ActionStatus) {
    return this.rows.filter((a) => a.status === status);
  }
  async updateStatus(id: string, status: ActionStatus) {
    const row = this.rows.find((a) => a.id === id)!;
    row.status = status;
    return row;
  }
  async transition(id: string, from: ActionStatus, to: ActionStatus) {
    const row = this.rows.find((a) => a.id === id);
    if (!row || row.status !== from) return null;
    row.status = to;
    return row;
  }
  async updatePendingPayload(id: string, payload: unknown) {
    const row = this.rows.find((a) => a.id === id);
    if (!row || row.status !== 'PENDING') return null;
    row.payload = payload;
    return row;
  }
}

export class MemoryBriefs implements BriefRepository {
  saved: Brief | null = null;
  async latest() {
    return this.saved;
  }
  async save(content: string) {
    this.saved = { content, createdAt: new Date() };
    return this.saved;
  }
}

export class MemoryTopics implements TopicRepository {
  constructor(private readonly topics: Topic[]) {}
  async listEnabled() {
    return this.topics.filter((t) => t.enabled);
  }
}

/** Records notify_user calls as if one device received them. */
export class RecordingNotifier implements Notifier {
  readonly sent: Array<{ title: string; body: string }> = [];
  async notify(n: Notification): Promise<NotifyResult> {
    this.sent.push({ title: n.title, body: n.body });
    return { delivered: 1, subscriptions: 1 };
  }
}

export class MemoryAlertsSent implements AlertSentRepository {
  readonly rows = new Set<string>();
  async sentOn(keys: readonly string[], date: string) {
    return keys.filter((k) => this.rows.has(`${date}|${k}`));
  }
  async record(keys: readonly string[], date: string) {
    for (const k of keys) this.rows.add(`${date}|${k}`);
  }
}

/** Job runs are not part of an eval; produce() never records them. */
export class NoJobRuns implements JobRunRepository {
  private fail(): never {
    throw new Error('job runs are not recorded in evals');
  }
  async start(): Promise<JobRun> {
    return this.fail();
  }
  async finish(): Promise<JobRun> {
    return this.fail();
  }
  async recent(): Promise<JobRun[]> {
    return [];
  }
  async succeededSince(): Promise<boolean> {
    return false;
  }
  async lastRun(): Promise<JobRun | null> {
    return null;
  }
  async failStale(): Promise<number> {
    return 0;
  }
}
