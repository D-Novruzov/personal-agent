import type { JobRunRepository } from './repositories';

/**
 * Template Method for jobs that must be auditable via the job_run table.
 *
 * run() is the fixed algorithm:
 *   1. record start (status RUNNING)
 *   2. execute() — the subclass's work
 *   3. record result (SUCCEEDED, or FAILED with the error message)
 *
 * Subclasses implement only execute(). The catch-up logic on startup inspects
 * job_run rows to decide what was missed.
 */
export abstract class ScheduledJob {
  protected constructor(
    public readonly jobName: string,
    private readonly jobRuns: JobRunRepository,
  ) {}

  async run(): Promise<void> {
    const started = await this.jobRuns.start(this.jobName);
    try {
      await this.execute();
      await this.jobRuns.finish(started.id, 'SUCCEEDED');
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await this.jobRuns.finish(started.id, 'FAILED', message);
      throw err;
    }
  }

  protected abstract execute(): Promise<void>;
}
