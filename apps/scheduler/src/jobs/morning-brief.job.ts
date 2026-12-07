import { Inject, Injectable } from '@nestjs/common';
import { JOB_QUEUE, JOB_RUN_REPOSITORY, localDate, ScheduledJob } from '@agent/core';
import type { EnqueueOptions, JobQueue, JobRunRepository } from '@agent/core';
import { runBriefPayloadSchema, type RunBriefPayload } from '@agent/contracts';
import { JOB_NAMES } from '@agent/queue';
import { SCHEDULER_CONFIG, type SchedulerConfig } from '../config/env';

/** pg-boss singleton slot for daily keys: one day. */
export const DAILY_SLOT_SECONDS = 86_400;

/** Daily tick -> enqueue run-brief. The agent container does the actual work. */
@Injectable()
export class MorningBriefJob extends ScheduledJob<RunBriefPayload> {
  readonly name = JOB_NAMES.MORNING_BRIEF_TICK;
  // MORNING_BRIEF_CRON, default 07:30 every day, in APP_TZ (default Asia/Tbilisi).
  readonly cron: string;
  readonly target = JOB_NAMES.RUN_BRIEF;

  constructor(
    @Inject(JOB_QUEUE) queue: JobQueue,
    @Inject(JOB_RUN_REPOSITORY) runs: JobRunRepository,
    @Inject(SCHEDULER_CONFIG) private readonly config: SchedulerConfig,
  ) {
    super(queue, runs);
    this.cron = config.MORNING_BRIEF_CRON;
  }

  protected async payload(now: Date): Promise<RunBriefPayload> {
    return runBriefPayloadSchema.parse({ trigger: 'schedule', requestedAt: now.toISOString() });
  }

  /** One scheduled brief per local day: the cron tick and a catch-up can't both queue one. */
  protected override enqueueOptions(now: Date): EnqueueOptions {
    return {
      singletonKey: `brief:${localDate(now, this.config.APP_TZ)}`,
      singletonSeconds: DAILY_SLOT_SECONDS,
    };
  }
}
