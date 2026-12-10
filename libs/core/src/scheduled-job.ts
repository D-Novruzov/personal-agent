import type { EnqueueOptions, JobQueue } from './queue';
import type { JobRunRepository } from './repositories';
import { startOfLocalDay } from './time';

/** What one tick did. */
export type TickResult =
  /** The target job was queued. */
  | { status: 'enqueued'; jobId: string }
  /** pg-boss's singleton slot already holds this job (another tick queued it). */
  | { status: 'deduplicated'; jobId: null }
  /** Our own JobRun table says this tick already succeeded today; nothing was sent. */
  | { status: 'skipped'; jobId: null; reason: string };

/**
 * Template Method for cron-driven jobs in the scheduler.
 *
 * A scheduled job never does business work itself: on each cron tick it
 * builds a payload and ENQUEUES the job the agent container consumes.
 *
 * run() is the fixed algorithm:
 *   1. record a JobRun (RUNNING)
 *   2. once-per-day jobs (dailyTimeZone() set): if a run of this tick already
 *      SUCCEEDED today (local date), record SUCCEEDED "skipped" and stop. Our
 *      own DB is the first duplicate guard; pg-boss's singleton slot is the second.
 *   3. payload() and enqueueOptions() — the steps subclasses customise
 *   4. enqueue(target, payload, options)
 *   5. record SUCCEEDED with what happened, or FAILED with the error (and rethrow)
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

  async run(now: Date = new Date()): Promise<TickResult> {
    const started = await this.jobRuns.start(this.name);
    try {
      const tz = this.dailyTimeZone();
      if (tz && (await this.jobRuns.succeededSince(this.name, startOfLocalDay(now, tz)))) {
        const reason = `already ran today (${tz}); nothing enqueued`;
        await this.jobRuns.finish(started.id, 'SUCCEEDED', null, `skipped: ${reason}`);
        return { status: 'skipped', jobId: null, reason };
      }
      const jobId = await this.queue.enqueue(
        this.target,
        await this.payload(now),
        this.enqueueOptions(now),
      );
      const result: TickResult = jobId
        ? { status: 'enqueued', jobId }
        : { status: 'deduplicated', jobId: null };
      await this.jobRuns.finish(
        started.id,
        'SUCCEEDED',
        null,
        jobId ? `enqueued ${this.target}` : `${this.target} already queued for this slot`,
      );
      return result;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await this.jobRuns.finish(started.id, 'FAILED', message.slice(0, 500));
      throw err;
    }
  }

  protected abstract payload(now: Date): Promise<TPayload>;

  /** Idempotency key for the enqueued job; none by default. */
  protected enqueueOptions(_now: Date): EnqueueOptions | undefined {
    return undefined;
  }

  /**
   * IANA zone of a once-per-local-day job; null (the default) for jobs that
   * may run any number of times a day.
   */
  protected dailyTimeZone(): string | null {
    return null;
  }
}
