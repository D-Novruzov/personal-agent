import { describe, expect, it } from 'vitest';
import type {
  Deadline,
  EnqueueOptions,
  JobQueue,
  JobRun,
  JobRunRepository,
  JobRunStatus,
  SettingsRepository,
  WatchlistRepository,
  DeadlineRepository,
} from '@agent/core';
import {
  DAILY_SLOT_SECONDS,
  DailyAlertsJob,
  MorningBriefJob,
  TickRunner,
  type TickConfig,
} from '@agent/queue';
import { catchUpDecision, staleSchedules } from './catch-up';

const config: TickConfig = {
  APP_TZ: 'Asia/Tbilisi',
  MORNING_BRIEF_CRON: '30 7 * * *',
  DAILY_ALERTS_CRON: '0 21 * * *',
};

class FakeQueue implements JobQueue {
  sent: Array<{ name: string; payload: unknown; options?: EnqueueOptions }> = [];
  private readonly keys = new Set<string>();
  /** Queue names whose enqueue is rejected (as pg-boss rejected the 86400 s slot). */
  reject = new Set<string>();
  async enqueue<T>(name: string, payload: T, options?: EnqueueOptions) {
    if (this.reject.has(name)) {
      throw new Error('throttling interval 86400s cannot exceed archive interval 43200s');
    }
    // Like pg-boss with singletonKey + singletonSeconds: a repeat key is not queued.
    if (options?.singletonKey) {
      if (this.keys.has(options.singletonKey)) return null;
      this.keys.add(options.singletonKey);
    }
    this.sent.push({ name, payload, options });
    return `job-${this.sent.length}`;
  }
  async schedule() {}
}

class FakeRuns implements JobRunRepository {
  runs: JobRun[] = [];
  async start(jobName: string) {
    const run: JobRun = {
      id: `r${this.runs.length}`,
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
  ) {
    const run = this.runs.find((r) => r.id === id)!;
    Object.assign(run, { status, error, outcome, finishedAt: new Date() });
    return run;
  }
  async lastRun(jobName: string) {
    return this.runs.filter((r) => r.jobName === jobName).at(-1) ?? null;
  }
  async failStale() {
    return 0;
  }
  async recent() {
    return this.runs;
  }
  async succeededSince(jobName: string, since: Date) {
    return this.runs.some(
      (r) => r.jobName === jobName && r.status === 'SUCCEEDED' && r.startedAt >= since,
    );
  }
}

const dl = (id: string, dueAt: string): Deadline => ({
  id,
  title: `t-${id}`,
  dueAt: new Date(dueAt),
  source: 'MANUAL',
  account: null,
  sourceMsgId: null,
  status: 'OPEN',
  note: null,
});

describe('idempotency keys use the local date in APP_TZ', () => {
  it('morning brief: brief:<local date>, one-day slot; a second run the same day is skipped by our own JobRun check', async () => {
    const queue = new FakeQueue();
    const runs = new FakeRuns();
    const job = new MorningBriefJob(queue, runs, config);
    // 22:00 UTC on Dec 7 is already Dec 8 in Tbilisi.
    const now = new Date('2026-12-07T22:00:00Z');
    expect(await job.run(now)).toEqual({ status: 'enqueued', jobId: 'job-1' });
    expect(queue.sent[0]!.options).toEqual({
      singletonKey: 'brief:2026-12-08',
      singletonSeconds: 86_400,
    });
    expect(queue.sent[0]!.payload).toEqual({ trigger: 'schedule', requestedAt: now.toISOString() });
    // The JobRun rows use the real clock; the check is "a SUCCEEDED run since local midnight".
    const again = await job.run(new Date());
    expect(again.status).toBe('skipped');
    expect(queue.sent).toHaveLength(1);
    expect(runs.runs.at(-1)!.outcome).toMatch(/^skipped: already ran today/);
  });

  it('the daily slot fits inside the pg-boss archive interval (2 days)', () => {
    expect(DAILY_SLOT_SECONDS).toBe(86_400);
  });

  it('daily alerts: alerts:<local date>, with due and overdue deadlines', async () => {
    const queue = new FakeQueue();
    const now = new Date('2026-12-08T17:00:00Z');
    const deadlines = {
      listOpen: async () => [
        dl('soon', '2026-12-09T10:00:00Z'),
        dl('late', '2026-12-06T10:00:00Z'),
        dl('ancient', '2026-11-20T10:00:00Z'),
      ],
    } as unknown as DeadlineRepository;
    const job = new DailyAlertsJob(
      queue,
      new FakeRuns(),
      { get: async () => null } as unknown as SettingsRepository,
      {
        list: async () => [{ ticker: 'NVDA', dropAlertPct: 3, addedAt: now }],
      } as unknown as WatchlistRepository,
      deadlines,
      config,
    );
    await job.run(now);
    const { payload, options } = queue.sent[0]! as {
      payload: Record<string, unknown>;
      options: EnqueueOptions;
    };
    expect(options).toEqual({ singletonKey: 'alerts:2026-12-08', singletonSeconds: 86_400 });
    expect(payload.deadlineWarningHours).toBe(48);
    expect(payload.dropAlert).toEqual({ defaultPct: 5, overrides: { NVDA: 3 } });
    expect((payload.dueDeadlines as Array<{ id: string }>).map((d) => d.id)).toEqual(['soon']);
    expect((payload.overdueDeadlines as Array<{ id: string }>).map((d) => d.id)).toEqual(['late']);
  });
});

describe('catch-up after downtime', () => {
  const job = { name: 'morning-brief', cron: '30 7 * * *' };
  const never = async () => false;

  it("runs when today's time has passed and there is no successful run today", async () => {
    const d = await catchUpDecision(job, 'Asia/Tbilisi', new Date('2026-12-08T06:00:00Z'), never);
    expect(d).toEqual({ run: true, missed: new Date('2026-12-08T03:30:00Z') });
  });

  it('skips when it already ran today (since local midnight)', async () => {
    let since: Date | undefined;
    const d = await catchUpDecision(
      job,
      'Asia/Tbilisi',
      new Date('2026-12-08T06:00:00Z'),
      async (_n, s) => {
        since = s;
        return true;
      },
    );
    expect(d).toMatchObject({ run: false, reason: 'already-ran' });
    expect(since?.toISOString()).toBe('2026-12-07T20:00:00.000Z');
  });

  it('leaves a job whose time has not come yet today to its cron', async () => {
    const d = await catchUpDecision(job, 'Asia/Tbilisi', new Date('2026-12-08T02:00:00Z'), never);
    expect(d).toEqual({ run: false, reason: 'not-due-yet' });
  });
});

describe('stale schedules', () => {
  it('are the stored schedules no registered job owns', () => {
    expect(
      staleSchedules(
        ['morning-brief', 'daily-alerts', 'weekly-digest'],
        ['morning-brief', 'daily-alerts'],
      ),
    ).toEqual(['weekly-digest']);
  });
});

describe('TickRunner: a tick that fails on its last attempt is notified', () => {
  const now = new Date('2026-12-08T03:30:00Z');
  const setup = () => {
    const queue = new FakeQueue();
    const runs = new FakeRuns();
    const job = new MorningBriefJob(queue, runs, config);
    return { queue, runs, job, runner: new TickRunner(queue, [job], config) };
  };

  it('records FAILED and queues notify-failure (one per tick per local day) on the last attempt', async () => {
    const { queue, runs, job, runner } = setup();
    queue.reject.add('run-brief');
    await expect(runner.run(job, { now, final: true })).rejects.toThrow(/archive interval/);
    expect(runs.runs[0]).toMatchObject({ jobName: 'morning-brief', status: 'FAILED' });
    expect(queue.sent).toEqual([
      {
        name: 'notify-failure',
        payload: {
          job: 'morning-brief',
          reason: 'throttling interval 86400s cannot exceed archive interval 43200s',
          failedAt: now.toISOString(),
        },
        options: {
          singletonKey: 'notify-failure:morning-brief:2026-12-08',
          singletonSeconds: 86_400,
        },
      },
    ]);
  });

  it('does not notify while pg-boss will still retry the tick', async () => {
    const { queue, job, runner } = setup();
    queue.reject.add('run-brief');
    await expect(runner.run(job, { now, final: false })).rejects.toThrow();
    expect(queue.sent).toEqual([]);
  });

  it('finds jobs by name (admin run-tick)', () => {
    const { runner } = setup();
    expect(runner.find('morning-brief')?.target).toBe('run-brief');
    expect(runner.find('nope')).toBeUndefined();
  });
});
