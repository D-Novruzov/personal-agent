import { writeFileSync, rmSync } from 'node:fs';
import { Inject, Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { isFinalAttempt, JOB_RUN_REPOSITORY } from '@agent/core';
import type { JobRunRepository, ScheduledJob } from '@agent/core';
import {
  PgBossQueue,
  SCHEDULER_SELF_CHECK,
  TICK_CONFIG,
  TickRunner,
  type TickConfig,
} from '@agent/queue';
import { catchUpDecision, staleSchedules } from './catch-up';

/** Present while the self-check fails; the compose healthcheck reports the container unhealthy. */
export const UNHEALTHY_FILE = '/tmp/scheduler-unhealthy';

/**
 * Declares each cron schedule in pg-boss (persisted in Postgres) and consumes
 * the tick: every tick goes through TickRunner.run(), which runs
 * ScheduledJob.run() (enqueue the job the agent consumes, record a JobRun)
 * and, when the last attempt fails, queues the failure push. Crons are
 * evaluated in APP_TZ (default Asia/Tbilisi), not UTC.
 *
 * On startup it also:
 *   - self-checks every queue policy and send option against pg-boss; a
 *     problem is logged as an error, recorded as a FAILED JobRun and makes the
 *     container unhealthy,
 *   - marks tick runs left RUNNING by a previous process as FAILED,
 *   - unschedules pg-boss schedules no registered job owns (stale names),
 *   - catches up: a job whose time today has passed with no successful run
 *     today runs once now.
 */
@Injectable()
export class SchedulerService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SchedulerService.name);
  private readonly bootedAt = new Date();

  constructor(
    private readonly queue: PgBossQueue,
    private readonly runner: TickRunner,
    @Inject(JOB_RUN_REPOSITORY) private readonly jobRuns: JobRunRepository,
    @Inject(TICK_CONFIG) private readonly config: TickConfig,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const tz = this.config.APP_TZ;
    await this.selfCheck();

    const interrupted = await this.jobRuns.failStale(
      this.runner.jobs.map((j) => j.name),
      this.bootedAt,
      'interrupted: the scheduler stopped during this tick',
    );
    if (interrupted) this.logger.warn(`marked ${interrupted} interrupted tick run(s) FAILED`);

    const stale = staleSchedules(
      await this.queue.scheduleNames(),
      this.runner.jobs.map((j) => j.name),
    );
    for (const name of stale) {
      await this.queue.unschedule(name);
      this.logger.warn(`unscheduled stale schedule "${name}" (no registered job)`);
    }

    for (const job of this.runner.jobs) {
      await this.queue.schedule(job.name, job.cron, {}, { tz });
      await this.queue.register({
        name: job.name,
        // Rethrows so pg-boss retries; the last attempt also queues the failure push.
        handle: async (_payload, meta) =>
          void (await this.runner.run(job, { final: isFinalAttempt(meta) })),
      });
      this.logger.log(`scheduled ${job.name} (${job.cron} ${tz}) -> ${job.target}`);
    }

    for (const job of this.runner.jobs) await this.catchUp(job, tz);
  }

  private async selfCheck(): Promise<void> {
    const run = await this.jobRuns.start(SCHEDULER_SELF_CHECK);
    const result = await this.queue.selfCheck();
    if (result.ok) {
      rmSync(UNHEALTHY_FILE, { force: true });
      await this.jobRuns.finish(
        run.id,
        'SUCCEEDED',
        null,
        'pg-boss accepts every queue policy and send option',
      );
      this.logger.log('pg-boss self-check passed');
      return;
    }
    for (const p of result.problems) this.logger.error(`pg-boss self-check: ${p}`);
    const error = `pg-boss would reject: ${result.problems.join(' | ')}`.slice(0, 500);
    await this.jobRuns.finish(run.id, 'FAILED', error);
    try {
      writeFileSync(UNHEALTHY_FILE, `${result.problems.join('\n')}\n`);
    } catch (err) {
      this.logger.error(`could not write ${UNHEALTHY_FILE}: ${String(err)}`);
    }
  }

  private async catchUp(job: ScheduledJob, tz: string): Promise<void> {
    const now = new Date();
    const decision = await catchUpDecision(job, tz, now, (name, since) =>
      this.jobRuns.succeededSince(name, since),
    );
    if (!decision.run) {
      this.logger.log(`catch-up ${job.name}: ${decision.reason}`);
      return;
    }
    this.logger.warn(
      `catch-up ${job.name}: missed ${decision.missed.toISOString()} (no successful run today), running now`,
    );
    try {
      // No pg-boss retry behind a catch-up: this attempt is the last one.
      const result = await this.runner.run(job, { now, final: true });
      this.logger.log(`catch-up ${job.name}: ${result.status}`);
    } catch {
      // Logged and reported by the runner.
    }
  }
}
