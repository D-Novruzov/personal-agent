import { Inject, Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { JOB_RUN_REPOSITORY, SCHEDULED_JOBS } from '@agent/core';
import type { JobRunRepository, ScheduledJob } from '@agent/core';
import { PgBossQueue } from '@agent/queue';
import { catchUpDecision, staleSchedules } from './catch-up';
import { SCHEDULER_CONFIG, type SchedulerConfig } from './config/env';

/**
 * Declares each cron schedule in pg-boss (persisted in Postgres) and consumes
 * the tick: every tick runs ScheduledJob.run(), which only enqueues the job the
 * agent container consumes and records a JobRun row. Crons are evaluated in
 * APP_TZ (default Asia/Tbilisi), not UTC.
 *
 * On startup it also:
 *   - unschedules pg-boss schedules no registered job owns (stale names),
 *   - catches up: a job whose time today has passed with no successful run
 *     today runs once now (its idempotency key keeps it to one per day).
 */
@Injectable()
export class SchedulerService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SchedulerService.name);

  constructor(
    private readonly queue: PgBossQueue,
    @Inject(SCHEDULED_JOBS) private readonly jobs: ScheduledJob[],
    @Inject(JOB_RUN_REPOSITORY) private readonly jobRuns: JobRunRepository,
    @Inject(SCHEDULER_CONFIG) private readonly config: SchedulerConfig,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const tz = this.config.APP_TZ;

    const stale = staleSchedules(
      await this.queue.scheduleNames(),
      this.jobs.map((j) => j.name),
    );
    for (const name of stale) {
      await this.queue.unschedule(name);
      this.logger.warn(`unscheduled stale schedule "${name}" (no registered job)`);
    }

    for (const job of this.jobs) {
      await this.queue.schedule(job.name, job.cron, {}, { tz });
      await this.queue.register({ name: job.name, handle: async () => void (await job.run()) });
      this.logger.log(`scheduled ${job.name} (${job.cron} ${tz}) -> ${job.target}`);
    }

    for (const job of this.jobs) await this.catchUp(job, tz);
  }

  private async catchUp(job: ScheduledJob, tz: string): Promise<void> {
    const now = new Date();
    const decision = await catchUpDecision(job, tz, now, (name, since) =>
      this.jobRuns.succeededSince(name, since),
    );
    if (!decision.run) {
      this.logger.log(`catch-up ${job.name}: ${decision.reason}`);
      return;
    }
    this.logger.warn(
      `catch-up ${job.name}: missed ${decision.missed.toISOString()} (no successful run today), running now`,
    );
    try {
      const jobId = await job.run(now);
      this.logger.log(
        `catch-up ${job.name}: ${jobId ? `enqueued ${jobId}` : 'already enqueued today'}`,
      );
    } catch (err) {
      this.logger.error(
        `catch-up ${job.name} failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}
