import { Controller, Get, Inject, NotFoundException, Post } from '@nestjs/common';
import { BRIEF_REPOSITORY, JOB_QUEUE } from '@agent/core';
import type { BriefRepository, JobQueue } from '@agent/core';
import {
  runBriefPayloadSchema,
  type Brief,
  type RunBriefPayload,
  type RunBriefResponse,
} from '@agent/contracts';
import { JOB_NAMES } from '@agent/queue';

@Controller('brief')
export class BriefController {
  constructor(
    @Inject(BRIEF_REPOSITORY) private readonly briefs: BriefRepository,
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
  ) {}

  /** GET /api/brief/latest — the single kept brief. */
  @Get('latest')
  async latest(): Promise<Brief> {
    const brief = await this.briefs.latest();
    if (!brief) throw new NotFoundException('no brief yet');
    return { content: brief.content, createdAt: brief.createdAt.toISOString() };
  }

  /** POST /api/brief/run — enqueue an on-demand run-brief job. */
  @Post('run')
  async run(): Promise<RunBriefResponse> {
    const payload: RunBriefPayload = runBriefPayloadSchema.parse({
      trigger: 'manual',
      requestedAt: new Date().toISOString(),
    });
    const jobId = await this.queue.enqueue(JOB_NAMES.RUN_BRIEF, payload);
    return { jobId: jobId ?? 'deduplicated' };
  }
}
