import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { PgBossQueue, JOB_NAMES } from '@agent/queue';
import { PingJobHandler } from './jobs/ping.handler';
import { HeartbeatJobHandler } from './jobs/heartbeat.handler';

/**
 * On startup: register job consumers and (re)declare the heartbeat schedule.
 * Runs after the module is initialised so pg-boss is already started.
 */
@Injectable()
export class WorkerService implements OnApplicationBootstrap {
  private readonly logger = new Logger(WorkerService.name);

  constructor(
    private readonly queue: PgBossQueue,
    private readonly ping: PingJobHandler,
    private readonly heartbeat: HeartbeatJobHandler,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.register(this.ping);
    await this.queue.register(this.heartbeat);

    // Every 5 minutes. pg-boss persists the schedule in Postgres.
    await this.queue.schedule(JOB_NAMES.HEARTBEAT, '*/5 * * * *', {
      at: new Date().toISOString(),
    });

    this.logger.log('worker ready: handlers registered, heartbeat scheduled (*/5 * * * *)');
  }
}
