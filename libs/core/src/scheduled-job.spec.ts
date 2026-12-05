import { describe, expect, it } from 'vitest';
import { ScheduledJob } from './scheduled-job';
import type { JobRun, JobRunRepository, JobRunStatus } from './index';

// A fake JobRunRepository that records how run() drives it.
class FakeJobRuns implements JobRunRepository {
  public started: string[] = [];
  public finished: Array<{ status: JobRunStatus; error: string | null }> = [];
  private seq = 0;

  async start(jobName: string): Promise<JobRun> {
    this.started.push(jobName);
    return {
      id: `run-${++this.seq}`,
      jobName,
      startedAt: new Date(),
      finishedAt: null,
      status: 'RUNNING',
    };
  }

  async finish(_id: string, status: Exclude<JobRunStatus, 'RUNNING'>, error: string | null = null) {
    this.finished.push({ status, error });
    return {
      id: _id,
      jobName: 'x',
      startedAt: new Date(),
      finishedAt: new Date(),
      status,
      error,
    } satisfies JobRun;
  }
}

class OkJob extends ScheduledJob {
  constructor(runs: JobRunRepository) {
    super('ok-job', runs);
  }
  protected async execute(): Promise<void> {
    /* succeeds */
  }
}

class BoomJob extends ScheduledJob {
  constructor(runs: JobRunRepository) {
    super('boom-job', runs);
  }
  protected async execute(): Promise<void> {
    throw new Error('kaboom');
  }
}

describe('ScheduledJob (Template Method)', () => {
  it('records SUCCEEDED when execute() resolves', async () => {
    const runs = new FakeJobRuns();
    await new OkJob(runs).run();
    expect(runs.started).toEqual(['ok-job']);
    expect(runs.finished).toEqual([{ status: 'SUCCEEDED', error: null }]);
  });

  it('records FAILED (with the message) and rethrows when execute() throws', async () => {
    const runs = new FakeJobRuns();
    await expect(new BoomJob(runs).run()).rejects.toThrowError('kaboom');
    expect(runs.started).toEqual(['boom-job']);
    expect(runs.finished).toEqual([{ status: 'FAILED', error: 'kaboom' }]);
  });
});
