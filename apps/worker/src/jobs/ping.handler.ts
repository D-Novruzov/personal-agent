import { Injectable, Logger } from '@nestjs/common';
import type { JobHandler } from '@agent/core';
import { JOB_NAMES } from '@agent/queue';
import type { PingPayload } from '@agent/contracts';

/** Consumes "ping" jobs enqueued by the api — proves the queue wiring. */
@Injectable()
export class PingJobHandler implements JobHandler<PingPayload> {
  readonly name = JOB_NAMES.PING;
  private readonly logger = new Logger(PingJobHandler.name);

  async handle(payload: PingPayload): Promise<void> {
    this.logger.log(`ping job received: ${JSON.stringify(payload)}`);
  }
}
