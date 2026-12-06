import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { PgBossQueue } from '@agent/queue';
import { ExecuteApprovedActionConsumer } from './execute-approved-action.consumer';
import { RunAlertsConsumer } from './run-alerts.consumer';
import { RunBriefConsumer } from './run-brief.consumer';

/** Registers the pg-boss consumers once the app (and pg-boss) has started. */
@Injectable()
export class JobsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(JobsService.name);

  constructor(
    private readonly queue: PgBossQueue,
    private readonly brief: RunBriefConsumer,
    private readonly alerts: RunAlertsConsumer,
    private readonly execute: ExecuteApprovedActionConsumer,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.register(this.brief);
    await this.queue.register(this.alerts);
    await this.queue.register(this.execute);
    this.logger.log('job consumers registered');
  }
}
