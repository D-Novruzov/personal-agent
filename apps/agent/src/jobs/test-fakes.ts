// Hand-written fakes for the job consumer tests (no mocking library).
import type {
  AlertSentRepository,
  Brief,
  BriefRepository,
  Deadline,
  DeadlineRepository,
  JobRun,
  JobRunRepository,
  JobRunStatus,
  Notification,
  MarketData,
  Notifier,
  NotifyResult,
  Quote,
  Setting,
  SettingsRepository,
  WatchlistItem,
  WatchlistRepository,
} from '@agent/core';

/** Records every push; `devices` decides how many accept it (0 = none subscribed). */
export class FakeNotifier implements Notifier {
  sent: Notification[] = [];
  devices = 1;
  error: Error | null = null;
  async notify(n: Notification): Promise<NotifyResult> {
    if (this.error) throw this.error;
    this.sent.push(n);
    return { delivered: this.devices, subscriptions: this.devices };
  }
}

export class FakeAlertsSent implements AlertSentRepository {
  rows = new Set<string>();
  async sentOn(keys: readonly string[], date: string) {
    return keys.filter((k) => this.rows.has(`${date}|${k}`));
  }
  async record(keys: readonly string[], date: string) {
    for (const k of keys) this.rows.add(`${date}|${k}`);
  }
}

export class FakeRuns implements JobRunRepository {
  runs: JobRun[] = [];
  async start(jobName: string): Promise<JobRun> {
    const run: JobRun = {
      id: `r${this.runs.length + 1}`,
      jobName,
      startedAt: new Date(),
      finishedAt: null,
      status: 'RUNNING',
      error: null,
      outcome: null,
    };
    this.runs.push(run);
    return run;
  }
  async finish(
    id: string,
    status: Exclude<JobRunStatus, 'RUNNING'>,
    error: string | null = null,
    outcome: string | null = null,
  ): Promise<JobRun> {
    const run = this.runs.find((r) => r.id === id)!;
    Object.assign(run, { status, error, outcome, finishedAt: new Date() });
    return run;
  }
  async recent(limit: number) {
    return [...this.runs].reverse().slice(0, limit);
  }
  async succeededSince() {
    return false;
  }
  async lastRun(jobName: string) {
    return this.runs.filter((r) => r.jobName === jobName).at(-1) ?? null;
  }
  async failStale() {
    return 0;
  }
  /** The single finished run (most tests run one job once). */
  get last(): JobRun {
    return this.runs.at(-1)!;
  }
}

export class MemorySettings implements SettingsRepository {
  constructor(private readonly values: Record<string, unknown> = {}) {}
  async get(key: string): Promise<Setting | null> {
    return key in this.values ? { key, value: this.values[key], updatedAt: new Date() } : null;
  }
  async set(key: string, value: unknown): Promise<Setting> {
    this.values[key] = value;
    return { key, value, updatedAt: new Date() };
  }
  async all(): Promise<Setting[]> {
    return Object.entries(this.values).map(([key, value]) => ({
      key,
      value,
      updatedAt: new Date(),
    }));
  }
}

export class MemoryWatchlist implements WatchlistRepository {
  constructor(private readonly tickers: string[] = []) {}
  async list(): Promise<WatchlistItem[]> {
    return this.tickers.map((ticker) => ({ ticker, dropAlertPct: null, addedAt: new Date(0) }));
  }
  async add(): Promise<WatchlistItem> {
    throw new Error('not used');
  }
  async remove(): Promise<void> {}
}

/** Open deadlines; only the reads the consumers use. */
export class MemoryDeadlines implements DeadlineRepository {
  constructor(public open: Deadline[] = []) {}
  async listOpen() {
    return this.open;
  }
  async listAll() {
    return this.open;
  }
  async create(): Promise<Deadline> {
    throw new Error('not used');
  }
  async findById() {
    return null;
  }
  async findBySourceMsgId() {
    return null;
  }
  async updateStatus(): Promise<Deadline> {
    throw new Error('not used');
  }
}

export const deadline = (id: string, title: string, dueAt: Date): Deadline => ({
  id,
  title,
  dueAt,
  source: 'MANUAL',
  account: null,
  sourceMsgId: null,
  status: 'OPEN',
  note: null,
});

export class MemoryBriefs implements BriefRepository {
  saved: string[] = [];
  async latest(): Promise<Brief | null> {
    return null;
  }
  async save(content: string): Promise<Brief> {
    this.saved.push(content);
    return { content, createdAt: new Date() };
  }
}

/** Quotes by ticker: change % against a previous close of 100, quoted at `at`. */
export class FixedMarket implements MarketData {
  constructor(
    private readonly changes: Record<string, number>,
    private readonly at: Date,
  ) {}
  async getQuote(symbol: string): Promise<Quote> {
    const changePct = this.changes[symbol] ?? 0;
    return {
      symbol,
      current: 100 + changePct,
      previousClose: 100,
      change: changePct,
      changePct,
      at: this.at,
    };
  }
  async getCompanyNews() {
    return [];
  }
  async getEarningsCalendar() {
    return [];
  }
}
