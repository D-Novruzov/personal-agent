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

export const MANUAL_BRIEF_SINGLETON = { singletonKey: 'brief:manual', singletonSeconds: 120 };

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

  /**
   * POST /api/brief/run — enqueue an on-demand run-brief job. Idempotency key
   * "brief:manual" with a 120 s slot: a double tap does not queue two runs,
   * a later rerun does. pg-boss slots are aligned to the clock (00:00, 00:02,
   * …), so two taps on either side of a slot boundary can still both queue.
   */
  @Post('run')
  async run(): Promise<RunBriefResponse> {
    const payload: RunBriefPayload = runBriefPayloadSchema.parse({
      trigger: 'manual',
      requestedAt: new Date().toISOString(),
    });
    const jobId = await this.queue.enqueue(JOB_NAMES.RUN_BRIEF, payload, MANUAL_BRIEF_SINGLETON);
    return jobId ? { status: 'queued', jobId } : { status: 'already_running', jobId: null };
  }
}
