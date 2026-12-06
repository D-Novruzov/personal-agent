import { describe, expect, it } from 'vitest';
import { ScheduledJob } from './scheduled-job';
import type { JobQueue, JobRun, JobRunRepository, JobRunStatus } from './index';

class FakeJobRuns implements JobRunRepository {
  public started: string[] = [];
  public finished: Array<{ status: JobRunStatus; error: string | null }> = [];

  async start(jobName: string): Promise<JobRun> {
    this.started.push(jobName);
    return {
      id: 'run-1',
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
}

class FakeQueue implements JobQueue {
  public sent: Array<{ name: string; payload: unknown }> = [];
  constructor(private readonly fail = false) {}
  async enqueue<T>(name: string, payload: T): Promise<string | null> {
    if (this.fail) throw new Error('queue down');
    this.sent.push({ name, payload });
    return 'job-1';
  }
  async schedule(): Promise<void> {}
}

class TickJob extends ScheduledJob<{ n: number }> {
  readonly name = 'tick';
  readonly cron = '0 7 * * *';
  readonly target = 'run-tick';
  constructor(queue: JobQueue, runs: JobRunRepository) {
    super(queue, runs);
  }
  protected async payload() {
    return { n: 42 };
  }
}

describe('ScheduledJob (Template Method)', () => {
  it('enqueues the target job with the payload and records SUCCEEDED', async () => {
    const runs = new FakeJobRuns();
    const queue = new FakeQueue();
    await expect(new TickJob(queue, runs).run()).resolves.toBe('job-1');
    expect(queue.sent).toEqual([{ name: 'run-tick', payload: { n: 42 } }]);
    expect(runs.started).toEqual(['tick']);
    expect(runs.finished).toEqual([{ status: 'SUCCEEDED', error: null }]);
  });

  it('records FAILED (with the message) and rethrows when enqueue fails', async () => {
    const runs = new FakeJobRuns();
    await expect(new TickJob(new FakeQueue(true), runs).run()).rejects.toThrowError('queue down');
    expect(runs.finished).toEqual([{ status: 'FAILED', error: 'queue down' }]);
  });
});
