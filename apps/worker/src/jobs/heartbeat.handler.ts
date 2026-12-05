import { Injectable, Logger } from '@nestjs/common';
import type { JobHandler } from '@agent/core';
import { JOB_NAMES } from '@agent/queue';
import type { HeartbeatPayload } from '@agent/contracts';

/** Consumes the scheduled "heartbeat" job — proves cron scheduling works. */
@Injectable()
export class HeartbeatJobHandler implements JobHandler<HeartbeatPayload> {
  readonly name = JOB_NAMES.HEARTBEAT;
  private readonly logger = new Logger(HeartbeatJobHandler.name);

  async handle(payload: HeartbeatPayload): Promise<void> {
    this.logger.log(`heartbeat at ${payload.at}`);
  }
}
