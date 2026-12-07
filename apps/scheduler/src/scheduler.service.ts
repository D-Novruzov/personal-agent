import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import type { ScheduledJob } from '@agent/core';
import { PgBossQueue } from '@agent/queue';
import { schedulerEnv } from './config/env';
import { DailyAlertsJob } from './jobs/daily-alerts.job';
import { MorningBriefJob } from './jobs/morning-brief.job';

/**
 * Declares each cron schedule in pg-boss (persisted in Postgres) and consumes
 * the tick: every tick runs ScheduledJob.run(), which only enqueues the job the
 * agent container consumes and records a JobRun row. Crons are evaluated in
 * SCHEDULER_TZ (default Asia/Tbilisi), not UTC.
 */
@Injectable()
export class SchedulerService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SchedulerService.name);

  constructor(
    private readonly queue: PgBossQueue,
    private readonly morningBrief: MorningBriefJob,
    private readonly dailyAlerts: DailyAlertsJob,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const jobs: ScheduledJob[] = [this.morningBrief, this.dailyAlerts];
    const tz = schedulerEnv().SCHEDULER_TZ;
    for (const job of jobs) {
      await this.queue.schedule(job.name, job.cron, {}, { tz });
      await this.queue.register({ name: job.name, handle: async () => void (await job.run()) });
      this.logger.log(`scheduled ${job.name} (${job.cron} ${tz}) -> ${job.target}`);
    }
  }
}
