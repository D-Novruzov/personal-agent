import { Controller, Inject, Post } from '@nestjs/common';
import { JOB_QUEUE } from '@agent/core';
import type { JobQueue } from '@agent/core';
import { JOB_NAMES } from '@agent/queue';
import { pingPayloadSchema } from '@agent/contracts';
import type { PingResponse } from '@agent/contracts';

/**
 * Temporary endpoint to prove the api -> Postgres -> worker wiring.
 * POST /jobs/ping enqueues a "ping" job the worker logs. Removed once real
 * endpoints exist.
 */
@Controller('jobs')
export class JobsController {
  constructor(@Inject(JOB_QUEUE) private readonly queue: JobQueue) {}

  @Post('ping')
  async ping(): Promise<PingResponse> {
    const payload = pingPayloadSchema.parse({ message: 'ping', at: new Date().toISOString() });
    const jobId = await this.queue.enqueue(JOB_NAMES.PING, payload);
    return { enqueued: true, jobId };
  }
}
