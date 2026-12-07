import type { EnqueueOptions, JobQueue } from './queue';
import type { JobRunRepository } from './repositories';

/**
 * Template Method for cron-driven jobs in the scheduler.
 *
 * A scheduled job never does business work itself: on each cron tick it
 * builds a payload and ENQUEUES the job the agent container consumes.
 *
 * run() is the fixed algorithm:
 *   1. record a JobRun (RUNNING)
 *   2. payload() and enqueueOptions() — the steps subclasses customise
 *   3. enqueue(target, payload, options)
 *   4. record SUCCEEDED, or FAILED with the error (and rethrow)
 */
export abstract class ScheduledJob<TPayload = unknown> {
  /** pg-boss queue that receives the cron tick (consumed by the scheduler). */
  abstract readonly name: string;
  /** Cron expression for the tick. */
  abstract readonly cron: string;
  /** Job enqueued on each tick (consumed by the agent container). */
  abstract readonly target: string;

  protected constructor(
    private readonly queue: JobQueue,
    private readonly jobRuns: JobRunRepository,
  ) {}

  /** Resolves to the enqueued job id, or null when the idempotency key deduplicated it. */
  async run(now: Date = new Date()): Promise<string | null> {
    const started = await this.jobRuns.start(this.name);
    try {
      const jobId = await this.queue.enqueue(
        this.target,
        await this.payload(now),
        this.enqueueOptions(now),
      );
      await this.jobRuns.finish(started.id, 'SUCCEEDED');
      return jobId;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await this.jobRuns.finish(started.id, 'FAILED', message);
      throw err;
    }
  }

  protected abstract payload(now: Date): Promise<TPayload>;

  /** Idempotency key for the enqueued job; none by default. */
  protected enqueueOptions(_now: Date): EnqueueOptions | undefined {
    return undefined;
  }
}
