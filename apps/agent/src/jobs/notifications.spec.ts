import { describe, expect, it } from 'vitest';
import type { AgentOptions, BriefOutput } from '@agent/agent';
import type { JobMeta, Notification } from '@agent/core';
import type { RunAlertsPayload, RunBriefPayload } from '@agent/contracts';
import type { AlertWording, EnrichRequest } from './alert-enricher';
import { JobFailedConsumer } from './job-failed.consumer';
import { JobNotifier } from './job-notifier';
import { JobsController } from './jobs.controller';
import { briefNotification, alertNotification } from './notification-text';
import { RunAlertsConsumer } from './run-alerts.consumer';
import { RunBriefConsumer } from './run-brief.consumer';
import { describeRunError } from './recorded-job';
import {
  deadline,
  FakeAlertsSent,
  FakeNotifier,
  FakeRuns,
  FixedMarket,
  MemoryBriefs,
  MemoryDeadlines,
  MemorySettings,
  MemoryWatchlist,
} from './test-fakes';

const HOUR = 3_600_000;
const ctx = {
  lang: 'en' as const,
  timeZone: 'Asia/Tbilisi',
  now: new Date('2026-12-08T06:00:00Z'),
};

describe('notification text (code, not the agent)', () => {
  it('brief: due deadlines first, then flagged items, at most three lines', () => {
    const n = briefNotification(
      {
        flagged: [
          { topic: 'Uni', item: 'OM report due Wed', reason: 'deadline tomorrow' },
          { topic: 'Mail', item: 'Prof. Beridze', reason: 'asks for a reply today' },
          { topic: 'Markets', item: 'NVDA', reason: 'down 7%, past the 5% threshold' },
          { topic: 'Markets', item: 'AAPL', reason: 'earnings tonight' },
        ],
      },
      [{ id: 'd1', title: 'OM report', dueAt: '2026-12-09T16:00:00Z' }],
      ctx,
    );
    expect(n.title).toBe('Morning brief');
    expect(n.screen).toBe('brief');
    expect(n.body.split('\n')).toEqual([
      'OM report — due Wed 20:00',
      'Prof. Beridze — asks for a reply today',
      'NVDA — down 7%, past the 5% threshold',
      '+1 more',
    ]);
  });

  it('brief: "Nothing urgent today" on a quiet day, in Georgian when set', () => {
    expect(briefNotification({ flagged: [] }, [], ctx).body).toBe('Nothing urgent today');
    expect(briefNotification({ flagged: [] }, [], { ...ctx, lang: 'ka' })).toEqual({
      title: 'დილის მიმოხილვა',
      body: 'დღეს სასწრაფო არაფერია',
      screen: 'brief',
    });
  });

  it('alerts: drop title with change %, body with the threshold; deadlines with due time', () => {
    const drop = alertNotification(
      {
        kind: 'drop',
        subject: 'NVDA',
        key: 'drop:NVDA',
        line: '',
        drop: { ticker: 'NVDA', price: 92.9, changePct: -7.1, thresholdPct: 5 },
      },
      ctx,
    );
    expect(drop).toEqual({
      title: 'NVDA -7.10%',
      body: '-7.10% today, past your -5% alert. Price 92.90.',
      screen: 'dashboard',
    });
    const due = {
      id: 'd1',
      title: 'OM report',
      dueAt: new Date(ctx.now.getTime() + 5.5 * HOUR).toISOString(),
    };
    expect(
      alertNotification(
        { kind: 'deadline', subject: 'd1', key: 'deadline:d1', line: '', deadline: due },
        ctx,
      ),
    ).toEqual({ title: 'OM report', body: 'due Tue 15:30 — due in 6 h', screen: 'deadlines' });
    expect(
      alertNotification(
        { kind: 'overdue', subject: 'd1', key: 'overdue:d1', line: '', deadline: due },
        ctx,
      ).body,
    ).toBe('was due Tue 15:30 — overdue');
  });

  it('names a killed SDK process (OOM) in the run error', () => {
    expect(describeRunError(new Error('Claude Code process terminated by signal SIGKILL'))).toBe(
      'agent process was killed (SIGKILL; likely out of memory)',
    );
    expect(describeRunError(new Error('Claude Code process exited with code 137'))).toBe(
      'agent process was killed (SIGKILL; likely out of memory)',
    );
    expect(describeRunError(new Error('upstream down\n  at x'))).toBe('upstream down');
  });
});

// ---- morning brief ------------------------------------------------------------

/** The consumer with the agent run replaced: process() → save → push is what is tested. */
class TestBrief extends RunBriefConsumer {
  result: BriefOutput | Error = { markdown: '# Morning brief', flagged: [] };
  override async produce(): Promise<BriefOutput | null> {
    if (this.result instanceof Error) throw this.result;
    return this.result;
  }
}

const briefSetup = (settings: Record<string, unknown> = {}) => {
  const notifier = new FakeNotifier();
  const alertsSent = new FakeAlertsSent();
  const runs = new FakeRuns();
  const briefs = new MemoryBriefs();
  const deadlines = new MemoryDeadlines();
  const consumer = new TestBrief(
    {} as AgentOptions,
    { listEnabled: async () => [] },
    new MemoryWatchlist(),
    deadlines,
    new MemorySettings(settings),
    briefs,
    new FixedMarket({}, new Date()),
    runs,
    new JobNotifier(notifier, alertsSent),
  );
  return { notifier, runs, briefs, deadlines, consumer };
};

const scheduled: RunBriefPayload = { trigger: 'schedule', requestedAt: new Date().toISOString() };
const finalAttempt: JobMeta = { id: 'j1', retryCount: 1, retryLimit: 1 };

describe('run-brief: pushes "Morning brief" after saving', () => {
  it('saves, then pushes the top items with due deadlines first, and records the outcome', async () => {
    const { notifier, runs, briefs, deadlines, consumer } = briefSetup();
    deadlines.open = [deadline('d1', 'OM report', new Date(Date.now() + 10 * HOUR))];
    consumer.result = {
      markdown: '# Morning brief\n…',
      flagged: [{ topic: 'Mail', item: 'Prof. Beridze', reason: 'asks for a reply today' }],
    };
    await consumer.handle(scheduled, { id: 'j1' });
    expect(briefs.saved).toEqual(['# Morning brief\n…']);
    expect(notifier.sent).toHaveLength(1);
    expect(notifier.sent[0]).toMatchObject({ title: 'Morning brief', screen: 'brief' });
    expect(notifier.sent[0]!.body.split('\n')).toEqual([
      expect.stringMatching(/^OM report — due /),
      'Prof. Beridze — asks for a reply today',
    ]);
    expect(runs.last).toMatchObject({
      jobName: 'run-brief',
      status: 'SUCCEEDED',
      outcome: 'sent to 1 device(s)',
    });
  });

  it('scheduled: once per local day (a second run the same day does not push again)', async () => {
    const { notifier, runs, consumer } = briefSetup();
    await consumer.handle(scheduled, { id: 'j1' });
    await consumer.handle(scheduled, { id: 'j2' });
    expect(notifier.sent).toHaveLength(1);
    expect(runs.last.outcome).toBe('already notified today (brief:scheduled)');
  });

  it('"Brief me now" (manual) notifies on every run', async () => {
    const { notifier, consumer } = briefSetup();
    const manual: RunBriefPayload = { ...scheduled, trigger: 'manual' };
    await consumer.handle(manual, { id: 'm1' });
    await consumer.handle(manual, { id: 'm2' });
    expect(notifier.sent).toHaveLength(2);
  });

  it('Georgian when replyLanguage is "ka"', async () => {
    const { notifier, consumer } = briefSetup({ replyLanguage: 'ka' });
    await consumer.handle(scheduled, { id: 'j1' });
    expect(notifier.sent[0]).toMatchObject({
      title: 'დილის მიმოხილვა',
      body: 'დღეს სასწრაფო არაფერია',
    });
  });

  it('a failed push is recorded, not hidden', async () => {
    const { notifier, runs, consumer } = briefSetup();
    notifier.devices = 0;
    await consumer.handle(scheduled, { id: 'j1' });
    expect(runs.last).toMatchObject({
      status: 'SUCCEEDED',
      outcome: expect.stringMatching(/^push failed: /),
    });
  });

  it('a run that fails on its last attempt is FAILED and pushes "<job> failed" once per day', async () => {
    const { notifier, runs, consumer } = briefSetup();
    consumer.result = new Error('Claude Code process terminated by signal SIGKILL');
    await expect(consumer.handle(scheduled, finalAttempt)).rejects.toThrow(
      'agent process was killed (SIGKILL; likely out of memory)',
    );
    await expect(consumer.handle(scheduled, finalAttempt)).rejects.toThrow();
    expect(notifier.sent).toEqual([
      {
        title: 'Morning brief failed',
        body: 'agent process was killed (SIGKILL; likely out of memory)',
        screen: 'dashboard',
      },
    ]);
    expect(runs.runs.map((r) => r.status)).toEqual(['FAILED', 'FAILED']);
    expect(runs.runs[0]!.error).toBe('agent process was killed (SIGKILL; likely out of memory)');
    expect(runs.runs[0]!.outcome).toBe('sent to 1 device(s)');
    expect(runs.runs[1]!.outcome).toBe('already notified today (job-failed:run-brief)');
  });

  it('a failure with a retry left does not push yet', async () => {
    const { notifier, runs, consumer } = briefSetup();
    consumer.result = new Error('upstream down');
    await expect(
      consumer.handle(scheduled, { id: 'j1', retryCount: 0, retryLimit: 1 }),
    ).rejects.toThrow();
    expect(notifier.sent).toEqual([]);
    expect(runs.last.outcome).toBe('failed; will retry (attempt 1 of 2)');
  });

  it('the dead letter after it does not push a second time', async () => {
    const { notifier, consumer } = briefSetup();
    consumer.result = new Error('upstream down');
    await expect(consumer.handle(scheduled, finalAttempt)).rejects.toThrow();
    const deadLetter = new JobFailedConsumer(
      // the same AlertSent store: share the brief consumer's notifier
      (consumer as unknown as { notifier: JobNotifier }).notifier,
      new MemorySettings(),
      new FakeRuns(),
    );
    await deadLetter.handle(scheduled, { id: 'dl', output: { message: 'upstream down' } });
    expect(notifier.sent).toHaveLength(1);
  });
});

// ---- daily alerts -------------------------------------------------------------

const NOW = new Date('2026-12-08T17:00:00Z'); // Tuesday, US markets open

class TestAlerts extends RunAlertsConsumer {
  protected override now() {
    return NOW;
  }
}

class FakeWording implements AlertWording {
  calls: EnrichRequest[] = [];
  constructor(private readonly reply: Map<string, string> | Error) {}
  async enrich(req: EnrichRequest) {
    this.calls.push(req);
    if (this.reply instanceof Error) throw this.reply;
    return this.reply;
  }
}

const alertsSetup = (wording: FakeWording, changes: Record<string, number> = { NVDA: -7.1 }) => {
  const notifier = new FakeNotifier();
  const runs = new FakeRuns();
  const alertsSent = new FakeAlertsSent(); // one store, as in production
  const consumer = new TestAlerts(
    new MemoryWatchlist(Object.keys(changes)),
    new FixedMarket(changes, NOW),
    alertsSent,
    new MemorySettings(),
    wording,
    new JobNotifier(notifier, alertsSent),
    runs,
  );
  return { notifier, runs, consumer };
};

const alertsPayload = (over: Partial<RunAlertsPayload> = {}): RunAlertsPayload => ({
  requestedAt: NOW.toISOString(),
  dropAlert: { defaultPct: 5, overrides: {} },
  deadlineWarningHours: 48,
  dueDeadlines: [
    { id: 'd1', title: 'OM report', dueAt: new Date(NOW.getTime() + 20 * HOUR).toISOString() },
  ],
  overdueDeadlines: [],
  ...over,
});

const titles = (sent: Notification[]) => sent.map((n) => n.title);

describe('run-alerts: one push per candidate, in code', () => {
  it('the agent fails: every alert is still pushed with the deterministic text', async () => {
    const wording = new FakeWording(new Error('agent run timed out after 240 s'));
    const { notifier, runs, consumer } = alertsSetup(wording);
    await consumer.handle(alertsPayload());
    expect(titles(notifier.sent)).toEqual(['NVDA -7.10%', 'OM report']);
    expect(notifier.sent[0]!.body).toBe('-7.10% today, past your -5% alert. Price 92.90.');
    expect(runs.last).toMatchObject({
      status: 'SUCCEEDED',
      outcome:
        '2 alert(s): sent to 1 device(s); agent wording failed (agent run timed out after 240 s); plain text sent',
    });
  });

  it('the agent succeeds: its text is the drop body; deadlines keep the code text', async () => {
    const wording = new FakeWording(
      new Map([['drop:NVDA', 'NVDA fell 7.1% (alert at 5%) after export-curb news.']]),
    );
    const { notifier, consumer } = alertsSetup(wording);
    await consumer.handle(alertsPayload());
    expect(wording.calls[0]!.drops.map((c) => c.key)).toEqual(['drop:NVDA']);
    expect(notifier.sent.map((n) => n.body)).toEqual([
      'NVDA fell 7.1% (alert at 5%) after export-curb news.',
      expect.stringMatching(/^due .* — due in 20 h$/),
    ]);
  });

  it('no duplicates: a second run the same day sends nothing new', async () => {
    const wording = new FakeWording(new Map());
    const { notifier, runs, consumer } = alertsSetup(wording);
    await consumer.handle(alertsPayload());
    await consumer.handle(alertsPayload({ trigger: 'manual' }));
    expect(notifier.sent).toHaveLength(2);
    expect(runs.last.outcome).toBe('nothing to notify (markets open, 2 already notified today)');
  });

  it('only deadlines: the agent is not run', async () => {
    const wording = new FakeWording(new Map());
    const { notifier, consumer } = alertsSetup(wording, { NVDA: -1 });
    await consumer.handle(alertsPayload());
    expect(wording.calls).toEqual([]);
    expect(titles(notifier.sent)).toEqual(['OM report']);
  });

  it('nothing to notify is recorded as such', async () => {
    const { notifier, runs, consumer } = alertsSetup(new FakeWording(new Map()), { NVDA: 0 });
    await consumer.handle(alertsPayload({ dueDeadlines: [] }));
    expect(notifier.sent).toEqual([]);
    expect(runs.last.outcome).toBe('nothing to notify (markets open, 0 already notified today)');
  });
});

describe('GET /api/jobs/recent', () => {
  it('lists status, duration, error and the notification outcome', async () => {
    const { runs, consumer } = briefSetup();
    await consumer.handle(scheduled, { id: 'j1' });
    consumer.result = new Error('upstream down');
    await expect(consumer.handle(scheduled, finalAttempt)).rejects.toThrow();
    const recent = await new JobsController(runs).recent();
    expect(recent).toEqual([
      expect.objectContaining({
        name: 'run-brief',
        status: 'FAILED',
        error: 'upstream down',
        outcome: 'sent to 1 device(s)',
        durationMs: expect.any(Number),
      }),
      expect.objectContaining({
        name: 'run-brief',
        status: 'SUCCEEDED',
        error: null,
        outcome: 'sent to 1 device(s)',
        durationMs: expect.any(Number),
      }),
    ]);
  });
});
