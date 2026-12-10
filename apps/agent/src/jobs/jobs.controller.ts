import { Controller, Get, Inject } from '@nestjs/common';
import { JOB_RUN_REPOSITORY } from '@agent/core';
import type { JobRunRepository } from '@agent/core';
import { jobRunListSchema, type JobRunDto } from '@agent/contracts';

@Controller('jobs')
export class JobsController {
  constructor(@Inject(JOB_RUN_REPOSITORY) private readonly jobRuns: JobRunRepository) {}

  /**
   * GET /api/jobs/recent — the last 20 job runs (scheduler ticks and agent
   * consumers): status, duration, error and outcome (what was queued or
   * notified, e.g. "sent to 1 device(s)").
   */
  @Get('recent')
  async recent(): Promise<JobRunDto[]> {
    const runs = await this.jobRuns.recent(20);
    return jobRunListSchema.parse(
      runs.map((r) => ({
        name: r.jobName,
        status: r.status,
        startedAt: r.startedAt.toISOString(),
        finishedAt: r.finishedAt?.toISOString() ?? null,
        durationMs: r.finishedAt ? r.finishedAt.getTime() - r.startedAt.getTime() : null,
        error: r.error,
        outcome: r.outcome,
      })),
    );
  }
}
