import { Inject, Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { JOB_RUN_REPOSITORY } from '@agent/core';
import type { JobRunRepository } from '@agent/core';
import { PgBossQueue } from '@agent/queue';
import { ApprovedActionSweep } from './approved-action-sweep';
import { ExecuteApprovedActionConsumer } from './execute-approved-action.consumer';
import { JobFailedConsumer } from './job-failed.consumer';
import { NotifyFailureConsumer } from './notify-failure.consumer';
import { RunAlertsConsumer } from './run-alerts.consumer';
import { RunBriefConsumer } from './run-brief.consumer';

/**
 * Once the app (and pg-boss) has started:
 *   1. self-checks every queue policy and send option against pg-boss; a
 *      problem is logged as an error and turns GET /api/health "degraded",
 *   2. marks consumer runs left RUNNING by a previous process FAILED (the
 *      agent restarted or was killed mid-run, e.g. out of memory),
 *   3. registers the consumers — the dead letter first: the agent queues
 *      reference it (pg-boss foreign key),
 *   4. starts the approved-action sweep (now and hourly).
 */
@Injectable()
export class JobsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(JobsService.name);
  private readonly bootedAt = new Date();

  constructor(
    private readonly queue: PgBossQueue,
    private readonly brief: RunBriefConsumer,
    private readonly alerts: RunAlertsConsumer,
    private readonly execute: ExecuteApprovedActionConsumer,
    private readonly failed: JobFailedConsumer,
    private readonly notifyFailure: NotifyFailureConsumer,
    private readonly sweep: ApprovedActionSweep,
    @Inject(JOB_RUN_REPOSITORY) private readonly jobRuns: JobRunRepository,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const check = await this.queue.selfCheck();
    if (check.ok) this.logger.log('pg-boss self-check passed');
    for (const p of check.problems) this.logger.error(`pg-boss self-check: ${p}`);

    const consumers = [this.failed, this.notifyFailure, this.brief, this.alerts, this.execute];
    const interrupted = await this.jobRuns.failStale(
      consumers.map((c) => c.name),
      this.bootedAt,
      'interrupted: the agent restarted during this run (killed or out of memory?)',
    );
    if (interrupted) this.logger.warn(`marked ${interrupted} interrupted run(s) FAILED`);

    for (const consumer of consumers) await this.queue.register(consumer);
    this.logger.log('job consumers registered');
    this.sweep.start(this.queue, (id, failure) => this.execute.settle(id, failure));
  }
}
