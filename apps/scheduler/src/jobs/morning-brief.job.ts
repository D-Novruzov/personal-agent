import { Inject, Injectable } from '@nestjs/common';
import { JOB_QUEUE, JOB_RUN_REPOSITORY, ScheduledJob } from '@agent/core';
import type { JobQueue, JobRunRepository } from '@agent/core';
import { runBriefPayloadSchema, type RunBriefPayload } from '@agent/contracts';
import { JOB_NAMES } from '@agent/queue';

/** Daily tick -> enqueue run-brief. The agent container does the actual work. */
@Injectable()
export class MorningBriefJob extends ScheduledJob<RunBriefPayload> {
  readonly name = JOB_NAMES.MORNING_BRIEF_TICK;
  // Schedule is configured with MORNING_BRIEF_CRON (06:00 UTC by default).
  readonly cron = process.env.MORNING_BRIEF_CRON ?? '0 6 * * *';
  readonly target = JOB_NAMES.RUN_BRIEF;

  constructor(
    @Inject(JOB_QUEUE) queue: JobQueue,
    @Inject(JOB_RUN_REPOSITORY) runs: JobRunRepository,
  ) {
    super(queue, runs);
  }

  protected async payload(): Promise<RunBriefPayload> {
    return runBriefPayloadSchema.parse({
      trigger: 'schedule',
      requestedAt: new Date().toISOString(),
    });
  }
}
