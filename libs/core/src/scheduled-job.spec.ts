import { describe, expect, it } from 'vitest';
import { ScheduledJob } from './scheduled-job';
import {
  isFinalAttempt,
  type JobQueue,
  type JobRun,
  type JobRunRepository,
  type JobRunStatus,
} from './index';

class FakeJobRuns implements JobRunRepository {
  public started: string[] = [];
  public finished: Array<{ status: JobRunStatus; error: string | null; outcome: string | null }> =
    [];
  public succeededToday = false;
  public since: Date | undefined;

  async start(jobName: string): Promise<JobRun> {
    this.started.push(jobName);
    return {
      id: 'run-1',
      jobName,
      startedAt: new Date(),
      finishedAt: null,
      status: 'RUNNING',
      error: null,
      outcome: null,
    };
  }

  async finish(
    id: string,
    status: Exclude<JobRunStatus, 'RUNNING'>,
    error: string | null = null,
    outcome: string | null = null,
  ) {
    this.finished.push({ status, error, outcome });
    return {
      id,
      jobName: 'x',
      startedAt: new Date(),
      finishedAt: new Date(),
      status,
      error,
      outcome,
    };
  }
  async recent() {
    return [];
  }
  async succeededSince(_name: string, since: Date) {
    this.since = since;
    return this.succeededToday;
  }
  async lastRun() {
    return null;
  }
  async failStale() {
    return 0;
  }
}

class FakeQueue implements JobQueue {
  public sent: Array<{ name: string; payload: unknown }> = [];
  constructor(
    private readonly fail = false,
    private readonly dedupe = false,
  ) {}
  async enqueue<T>(name: string, payload: T): Promise<string | null> {
    if (this.fail) throw new Error('queue down');
    if (this.dedupe) return null;
    this.sent.push({ name, payload });
    return 'job-1';
  }
  async schedule(): Promise<void> {}
}

class TickJob extends ScheduledJob<{ n: number }> {
  readonly name = 'tick';
  readonly cron = '0 7 * * *';
  readonly target = 'run-tick';
  constructor(
    queue: JobQueue,
    runs: JobRunRepository,
    private readonly tz: string | null = null,
  ) {
    super(queue, runs);
  }
  protected async payload() {
    return { n: 42 };
  }
  protected override dailyTimeZone() {
    return this.tz;
  }
}

describe('ScheduledJob (Template Method)', () => {
  it('enqueues the target job with the payload and records SUCCEEDED with the outcome', async () => {
    const runs = new FakeJobRuns();
    const queue = new FakeQueue();
    await expect(new TickJob(queue, runs).run()).resolves.toEqual({
      status: 'enqueued',
      jobId: 'job-1',
    });
    expect(queue.sent).toEqual([{ name: 'run-tick', payload: { n: 42 } }]);
    expect(runs.started).toEqual(['tick']);
    expect(runs.finished).toEqual([
      { status: 'SUCCEEDED', error: null, outcome: 'enqueued run-tick' },
    ]);
  });

  it('reports a pg-boss singleton hit as deduplicated', async () => {
    const runs = new FakeJobRuns();
    await expect(new TickJob(new FakeQueue(false, true), runs).run()).resolves.toEqual({
      status: 'deduplicated',
      jobId: null,
    });
  });

  it('records FAILED (with the message) and rethrows when enqueue fails', async () => {
    const runs = new FakeJobRuns();
    await expect(new TickJob(new FakeQueue(true), runs).run()).rejects.toThrowError('queue down');
    expect(runs.finished).toEqual([{ status: 'FAILED', error: 'queue down', outcome: null }]);
  });

  it('a daily job that already succeeded today (local date) skips without enqueueing', async () => {
    const runs = new FakeJobRuns();
    runs.succeededToday = true;
    const queue = new FakeQueue();
    const result = await new TickJob(queue, runs, 'Asia/Tbilisi').run(
      new Date('2026-12-08T06:00:00Z'),
    );
    expect(result.status).toBe('skipped');
    expect(queue.sent).toEqual([]);
    // Local midnight in Tbilisi (UTC+4).
    expect(runs.since?.toISOString()).toBe('2026-12-07T20:00:00.000Z');
    expect(runs.finished[0]).toMatchObject({
      status: 'SUCCEEDED',
      outcome: expect.stringMatching(/^skipped/),
    });
  });
});

describe('isFinalAttempt', () => {
  it('is final when no retries are left, or without metadata', () => {
    expect(isFinalAttempt({ retryCount: 0, retryLimit: 2 })).toBe(false);
    expect(isFinalAttempt({ retryCount: 2, retryLimit: 2 })).toBe(true);
    expect(isFinalAttempt({ retryCount: 0, retryLimit: 0 })).toBe(true);
    expect(isFinalAttempt(undefined)).toBe(true);
  });
});
