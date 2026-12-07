import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { PgBossQueue } from '@agent/queue';
import { ApprovedActionSweep } from './approved-action-sweep';
import { ExecuteApprovedActionConsumer } from './execute-approved-action.consumer';
import { JobFailedConsumer } from './job-failed.consumer';
import { RunAlertsConsumer } from './run-alerts.consumer';
import { RunBriefConsumer } from './run-brief.consumer';

/**
 * Registers the pg-boss consumers once the app (and pg-boss) has started.
 * The dead letter first: the agent queues reference it (pg-boss foreign key).
 * Then starts the approved-action sweep (now and hourly).
 */
@Injectable()
export class JobsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(JobsService.name);

  constructor(
    private readonly queue: PgBossQueue,
    private readonly brief: RunBriefConsumer,
    private readonly alerts: RunAlertsConsumer,
    private readonly execute: ExecuteApprovedActionConsumer,
    private readonly failed: JobFailedConsumer,
    private readonly sweep: ApprovedActionSweep,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    for (const consumer of [this.failed, this.brief, this.alerts, this.execute]) {
      await this.queue.register(consumer);
    }
    this.logger.log('job consumers registered');
    this.sweep.start(this.queue, (id, failure) => this.execute.settle(id, failure));
  }
}
