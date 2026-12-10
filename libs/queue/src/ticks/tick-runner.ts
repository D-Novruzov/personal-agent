import { Inject, Injectable, Logger } from '@nestjs/common';
import { JOB_QUEUE, localDate, SCHEDULED_JOBS } from '@agent/core';
import type { JobQueue, ScheduledJob, TickResult } from '@agent/core';
import { notifyFailurePayloadSchema } from '@agent/contracts';
import { JOB_NAMES } from '../job-names';
import { notifyFailureOptions } from '../send-options';
import { TICK_CONFIG, type TickConfig } from './tick-config';

/** First line of an error, at most 200 characters: fits a notification. */
export function shortReason(err: unknown): string {
  const text = err instanceof Error ? err.message : String(err);
  const line = (text.split('\n')[0] ?? text).trim() || 'unknown error';
  return line.length > 200 ? `${line.slice(0, 199)}…` : line;
}

/**
 * The single code path that runs a tick: the scheduler's cron handler, its
 * catch-up, and the agent's POST /api/admin/run-tick/:job all go through
 * run(). A tick that fails on its last attempt (`final`) enqueues
 * notify-failure: the scheduler holds no push keys, so the agent sends
 * "Scheduled <job> failed: <reason>" (once per tick per local day).
 */
@Injectable()
export class TickRunner {
  private readonly logger = new Logger(TickRunner.name);

  constructor(
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
    @Inject(SCHEDULED_JOBS) readonly jobs: ScheduledJob[],
    @Inject(TICK_CONFIG) private readonly config: TickConfig,
  ) {}

  find(name: string): ScheduledJob | undefined {
    return this.jobs.find((j) => j.name === name);
  }

  async run(job: ScheduledJob, opts: { now?: Date; final: boolean }): Promise<TickResult> {
    const now = opts.now ?? new Date();
    try {
      const result = await job.run(now);
      this.logger.log(`${job.name}: ${result.status}${result.jobId ? ` (${result.jobId})` : ''}`);
      return result;
    } catch (err) {
      const reason = shortReason(err);
      this.logger.error(
        `${job.name} failed${opts.final ? ' (last attempt)' : ', will retry'}: ${reason}`,
      );
      if (opts.final) await this.reportFailure(job.name, reason, now);
      throw err;
    }
  }

  /** Never throws: the tick's own JobRun row already holds the error. */
  private async reportFailure(job: string, reason: string, now: Date): Promise<void> {
    try {
      const payload = notifyFailurePayloadSchema.parse({
        job,
        reason,
        failedAt: now.toISOString(),
      });
      await this.queue.enqueue(
        JOB_NAMES.NOTIFY_FAILURE,
        payload,
        notifyFailureOptions(job, localDate(now, this.config.APP_TZ)),
      );
    } catch (err) {
      this.logger.error(`could not queue the failure notification for ${job}: ${shortReason(err)}`);
    }
  }
}
