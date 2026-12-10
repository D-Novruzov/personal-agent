import type { ApiClient } from './client';
import type {
  Action,
  ActionStatus,
  Brief,
  ChatHandlers,
  CreateActionRequest,
  Deadline,
  DeadlineStatus,
  EmailActionPayload,
  HealthResponse,
  PushSubscriptionDto,
  PushTestResponse,
  JobRunDto,
  RunAlertsResponse,
  RunBriefResponse,
  Settings,
  SettingsUpdate,
  WatchlistItem,
} from './types';
import type { ChatRequest } from '@agent/contracts';

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const nowIso = () => new Date().toISOString();
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();

const SAMPLE_BRIEF = `# Morning brief

**Markets** (your watchlist movers)
- **NVDA** 2.1% — holding above its 50-day average; no news flagged.
- **AVGO** -3.4% — crossed your drop alert after soft networking guidance.
- **MU** -1.2% — memory pricing chatter; nothing actionable yet.

**University**
- New email from **Prof. Lindqvist** about the *Distributed Systems* project
  deadline — a draft reply is waiting in **Approvals**.

**Today**
- 2 deadlines inside your warning window (see Deadlines).
`;

/** In-memory adapter for tests and explicit development use; never production. */
export class MockApiClient implements ApiClient {
  private brief: Brief = { content: SAMPLE_BRIEF, createdAt: nowIso() };

  private actions: Action[] = [
    {
      id: 'act_personal_1',
      type: 'SEND_EMAIL',
      account: 'PERSONAL',
      status: 'PENDING',
      createdAt: nowIso(),
      payload: {
        to: ['recruiter@acme-careers.com'],
        subject: 'Re: Senior Engineer role — availability',
        body: 'Hi Dana,\n\nThanks for reaching out. I am open to a quick call next week — Tuesday or Wednesday afternoon works well. Could you share the team and comp range?\n\nBest,\nDavit',
      },
    },
    {
      id: 'act_university_1',
      type: 'SEND_EMAIL',
      account: 'UNIVERSITY',
      status: 'PENDING',
      createdAt: nowIso(),
      payload: {
        to: ['a.lindqvist@uni.example.edu'],
        cc: ['teammate@uni.example.edu'],
        subject: 'Distributed Systems project — draft submission',
        body: 'Dear Prof. Lindqvist,\n\nPlease find our draft design attached. We would appreciate feedback on the consistency model before the final deadline.\n\nKind regards,\nDavit',
        replyThreadId: 'thread_ds_project',
      },
    },
  ];

  private watchlist: WatchlistItem[] = [
    { ticker: 'NVDA', dropAlertPct: 5 },
    { ticker: 'AVGO', dropAlertPct: 3 },
    { ticker: 'MU' },
    { ticker: 'AAPL' },
    { ticker: 'MSFT' },
    { ticker: 'GOOGL' },
    { ticker: 'AMZN' },
    { ticker: 'META' },
    { ticker: 'TSLA', dropAlertPct: 8 },
    { ticker: 'AMD' },
    { ticker: 'TSM' },
    { ticker: 'ASML' },
    { ticker: 'SMCI', dropAlertPct: 10 },
  ];

  private deadlines: Deadline[] = [
    {
      id: 'dl_1',
      title: 'Distributed Systems — final report',
      dueAt: inDays(2),
      account: 'UNIVERSITY',
      status: 'UPCOMING',
    },
    {
      id: 'dl_2',
      title: 'Renew apartment insurance',
      dueAt: inDays(5),
      account: 'PERSONAL',
      status: 'UPCOMING',
    },
    {
      id: 'dl_3',
      title: 'Submit conference travel reimbursement',
      dueAt: inDays(9),
      account: 'UNIVERSITY',
      status: 'UPCOMING',
    },
  ];

  private settings: Settings = {
    alertDropPctDefault: 5,
    deadlineWarningHours: 48,
    deadlineScanDays: 15,
    replyLanguage: 'auto',
    voiceLanguage: 'ka-GE',
  };

  async getLatestBrief(): Promise<Brief> {
    await sleep(120);
    return this.brief;
  }

  async runBrief(): Promise<RunBriefResponse> {
    await sleep(400);
    this.brief = { content: SAMPLE_BRIEF, createdAt: nowIso() };
    return { status: 'queued', jobId: `job_${Math.random().toString(36).slice(2, 10)}` };
  }

  private jobs: JobRunDto[] = [];

  async runAlerts(): Promise<RunAlertsResponse> {
    await sleep(200);
    const startedAt = nowIso();
    this.jobs.unshift({
      name: 'run-alerts',
      status: 'SUCCEEDED',
      startedAt,
      finishedAt: startedAt,
      durationMs: 0,
      error: null,
      outcome: 'nothing to notify (markets open, 0 already notified today)',
    });
    return { status: 'queued', jobId: `job_${Math.random().toString(36).slice(2, 10)}` };
  }

  async getRecentJobs(): Promise<JobRunDto[]> {
    await sleep(80);
    return this.jobs.slice(0, 20);
  }

  async chat(req: ChatRequest, handlers: ChatHandlers, signal?: AbortSignal): Promise<void> {
    // Fake a tool call, then stream an answer token by token.
    await sleep(200);
    if (signal?.aborted) return;
    handlers.onTool('search_email', 'start');
    await sleep(500);
    handlers.onTool('search_email', 'done');

    const answer =
      `You asked: "${req.message}". ` +
      `I found one unread university email from Prof. Lindqvist about the Distributed Systems deadline. ` +
      `A draft reply is waiting in Approvals for you to review and send.`;
    for (const token of answer.split(/(\s+)/)) {
      if (signal?.aborted) return;
      handlers.onToken(token);
      await sleep(30);
    }
    handlers.onDone(req.sessionId ?? `sess_${Math.random().toString(36).slice(2, 8)}`);
  }

  async listActions(status: ActionStatus): Promise<Action[]> {
    await sleep(100);
    return this.actions.filter((a) => a.status === status);
  }

  async createAction(request: CreateActionRequest): Promise<Action> {
    const action: Action = {
      id: `act_${Math.random().toString(36).slice(2, 10)}`,
      type: 'SEND_EMAIL',
      account: request.account,
      status: 'PENDING',
      createdAt: nowIso(),
      payload: request.payload,
    };
    this.actions.unshift(action);
    return action;
  }

  async updateAction(id: string, payload: EmailActionPayload): Promise<Action> {
    const action = this.mustFindAction(id);
    if (action.status !== 'PENDING') throw new Error('can only edit PENDING actions');
    action.payload = payload;
    return action;
  }

  async approveAction(id: string): Promise<void> {
    this.mustFindAction(id).status = 'APPROVED';
  }

  async rejectAction(id: string): Promise<void> {
    this.mustFindAction(id).status = 'REJECTED';
  }

  async getSettings(): Promise<Settings> {
    await sleep(80);
    return this.settings;
  }

  async updateSettings(update: SettingsUpdate): Promise<Settings> {
    this.settings = { ...this.settings, ...update };
    return this.settings;
  }

  async getWatchlist(): Promise<WatchlistItem[]> {
    await sleep(80);
    return this.watchlist;
  }

  async addWatchlistItem(item: WatchlistItem): Promise<WatchlistItem[]> {
    const ticker = item.ticker.toUpperCase();
    this.watchlist = [...this.watchlist.filter((w) => w.ticker !== ticker), { ...item, ticker }];
    return this.watchlist;
  }

  async removeWatchlistItem(ticker: string): Promise<WatchlistItem[]> {
    this.watchlist = this.watchlist.filter((w) => w.ticker !== ticker);
    return this.watchlist;
  }

  async getDeadlines(): Promise<Deadline[]> {
    await sleep(80);
    return [...this.deadlines].sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  }

  async updateDeadline(id: string, status: DeadlineStatus): Promise<Deadline> {
    const dl = this.deadlines.find((d) => d.id === id);
    if (!dl) throw new Error(`deadline not found: ${id}`);
    dl.status = status;
    return dl;
  }

  private subscriptions = 0;

  async getPushPublicKey(): Promise<string> {
    return 'BMockPublicKey';
  }

  async subscribePush(_subscription: PushSubscriptionDto): Promise<void> {
    await sleep(100);
    this.subscriptions = 1;
  }

  async testPush(): Promise<PushTestResponse> {
    const n = this.subscriptions;
    return {
      result: n ? `sent to ${n} device(s)` : 'no devices subscribed',
      delivered: n,
      subscriptions: n,
    };
  }

  async getHealth(): Promise<HealthResponse> {
    return {
      status: 'ok',
      db: 'up',
      accounts: {
        PERSONAL: { read: true, send: true },
        UNIVERSITY: { read: true, send: false },
      },
      push: { configured: true, subscriptions: this.subscriptions },
    };
  }

  private mustFindAction(id: string): Action {
    const action = this.actions.find((a) => a.id === id);
    if (!action) throw new Error(`action not found: ${id}`);
    return action;
  }
}
