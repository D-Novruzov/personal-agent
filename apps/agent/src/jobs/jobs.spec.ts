import { describe, expect, it } from 'vitest';
import type { JobRun, JobRunRepository, JobRunStatus } from '@agent/core';
import type { MarketContext, QuoteFacts } from '@agent/agent';
import { z } from 'zod';
import { alertCandidates } from './alert-candidates';
import { describeFailedJob, failureReason } from './job-failed.consumer';
import { RecordedJob } from './recorded-job';

class FakeRuns implements JobRunRepository {
  finished: Array<{ status: JobRunStatus; error: string | null }> = [];
  started: string[] = [];
  async start(jobName: string): Promise<JobRun> {
    this.started.push(jobName);
    return {
      id: 'r1',
      jobName,
      startedAt: new Date(),
      finishedAt: null,
      status: 'RUNNING',
      error: null,
    };
  }
  async finish(id: string, status: Exclude<JobRunStatus, 'RUNNING'>, error: string | null = null) {
    this.finished.push({ status, error });
    return { id, jobName: 'x', startedAt: new Date(), finishedAt: new Date(), status, error };
  }
  async recent() {
    return [];
  }
  async succeededSince() {
    return false;
  }
}

class Echo extends RecordedJob<{ n: number }> {
  readonly name = 'echo';
  protected readonly schema = z.object({ n: z.number() });
  processed: number[] = [];
  constructor(
    runs: JobRunRepository,
    private readonly fail = false,
  ) {
    super(runs);
  }
  protected async process({ n }: { n: number }) {
    if (this.fail) throw new Error('upstream down');
    this.processed.push(n);
  }
}

describe('RecordedJob: consumers record their own JobRun', () => {
  it('records RUNNING -> SUCCEEDED under the queue name', async () => {
    const runs = new FakeRuns();
    const job = new Echo(runs);
    await job.handle({ n: 1 });
    expect(runs.started).toEqual(['echo']);
    expect(runs.finished).toEqual([{ status: 'SUCCEEDED', error: null }]);
    expect(job.processed).toEqual([1]);
  });

  it('a zod error is permanent: FAILED, logged, and NOT thrown (so pg-boss does not retry)', async () => {
    const runs = new FakeRuns();
    const job = new Echo(runs);
    await expect(job.handle({ n: 'one' })).resolves.toBeUndefined();
    expect(job.processed).toEqual([]);
    expect(runs.finished).toEqual([
      { status: 'FAILED', error: expect.stringMatching(/^invalid payload, not retried: n: /) },
    ]);
  });

  it('a failure in the work is recorded and rethrown (retry policy, then the dead letter)', async () => {
    const runs = new FakeRuns();
    await expect(new Echo(runs, true).handle({ n: 1 })).rejects.toThrow('upstream down');
    expect(runs.finished).toEqual([{ status: 'FAILED', error: 'upstream down' }]);
  });
});

const row = (symbol: string, changePct: number, thresholdPct = 5): QuoteFacts => ({
  symbol,
  available: true,
  price: 100,
  changePct,
  thresholdPct,
  crossesThreshold: changePct <= -thresholdPct,
  stale: false,
  onWatchlist: true,
});

const ctx = (rows: QuoteFacts[]): MarketContext => ({
  asOf: '2026-12-08T17:00:00.000Z',
  marketsOpenToday: true,
  lastSession: '2026-12-08',
  rows,
  crossings: rows.filter((r) => r.crossesThreshold),
});

describe('alertCandidates: deterministic decisions from pre-fetched data', () => {
  const payload = {
    dueDeadlines: [{ id: 'd1', title: 'OM report', dueAt: '2026-12-09T20:00:00.000Z' }],
    overdueDeadlines: [{ id: 'd0', title: 'Essay', dueAt: '2026-12-06T20:00:00.000Z' }],
  };

  it('drop crossings, due and overdue deadlines, each with its AlertSent key', () => {
    const c = alertCandidates(ctx([row('NVDA', -7.1), row('AAPL', -2)]), payload);
    expect(c.map((x) => x.key)).toEqual(['drop:NVDA', 'deadline:d1', 'overdue:d0']);
    expect(c[0]!.line).toBe('drop NVDA: 100 -7.10%, crosses its 5% drop threshold');
    expect(c[2]!.line).toMatch(/^overdue d0: "Essay" was due .* and is still open$/);
  });

  it('leaves out what was already notified today', () => {
    const c = alertCandidates(
      ctx([row('NVDA', -7.1)]),
      payload,
      new Set(['drop:NVDA', 'overdue:d0']),
    );
    expect(c.map((x) => x.key)).toEqual(['deadline:d1']);
  });

  it('markets closed: no drop candidates (prefetch marks no crossings)', () => {
    const closed = {
      ...ctx([{ ...row('NVDA', -7.1), crossesThreshold: false, stale: true }]),
      marketsOpenToday: false,
    };
    expect(alertCandidates(closed, { dueDeadlines: [], overdueDeadlines: [] })).toEqual([]);
  });
});

describe('job-failed (dead letter)', () => {
  it('recognises the failed queue from its payload', () => {
    expect(
      describeFailedJob({ trigger: 'schedule', requestedAt: '2026-12-08T03:30:00.000Z' }),
    ).toEqual({
      queue: 'run-brief',
      label: 'Morning brief',
    });
    expect(
      describeFailedJob({
        requestedAt: '2026-12-08T17:00:00.000Z',
        dropAlert: { defaultPct: 5, overrides: {} },
        deadlineWarningHours: 48,
        dueDeadlines: [],
      }).label,
    ).toBe('Daily alerts');
    expect(describeFailedJob({ actionId: '7f1c2c1e-1d2b-4c4e-9a7e-0c7c2b9f0a11' }).queue).toBe(
      'execute-approved-action',
    );
    expect(describeFailedJob({}).label).toBe('A background job');
  });

  it('takes the first line of the serialized error', () => {
    expect(
      failureReason({ message: 'brief run failed: error_max_turns\n    at …', stack: '…' }),
    ).toBe('brief run failed: error_max_turns');
    expect(failureReason({ value: { message: 'job failed by timeout in active state' } })).toBe(
      'job failed by timeout in active state',
    );
    expect(failureReason(undefined)).toBe('unknown error');
  });
});
