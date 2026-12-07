import { Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type { EnqueueOptions, JobHandler, JobQueue } from '@agent/core';
import PgBoss from 'pg-boss';
import { queuePolicy } from './queue-policies';

/** The pg-boss surface this adapter uses (a hand-written fake in tests). */
export type PgBossLike = Pick<
  PgBoss,
  | 'start'
  | 'stop'
  | 'on'
  | 'send'
  | 'schedule'
  | 'unschedule'
  | 'getSchedules'
  | 'work'
  | 'createQueue'
  | 'updateQueue'
  | 'getDb'
>;

/** pg-boss's default schema; this adapter never changes it. */
const PGBOSS_SCHEMA = 'pgboss';

export interface PgBossQueueOptions {
  connectionString: string;
  /**
   * Run pg-boss's cron monitor (timekeeper). Only the scheduler does; the
   * agent's instance consumes jobs and must not fire schedules.
   */
  schedule: boolean;
}

/**
 * pg-boss implementation of the JobQueue port.
 *
 * - producers inject the JOB_QUEUE port and call enqueue()/schedule().
 * - consumers inject the concrete class and additionally call register() to
 *   consume jobs.
 * - every queue gets its policy (retries, expiry, dead letter) from
 *   QUEUE_POLICIES before its first use.
 *
 * pg-boss stores everything in its own "pgboss" schema in the same Postgres
 * database — this is the ONLY channel between containers.
 */
export class PgBossQueue implements JobQueue, OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PgBossQueue.name);
  private readonly ready = new Map<string, Promise<void>>();
  private started = false;

  constructor(private readonly boss: PgBossLike) {
    this.boss.on('error', (err) => this.logger.error('pg-boss error', err));
  }

  static connect(options: PgBossQueueOptions): PgBossQueue {
    return new PgBossQueue(
      new PgBoss({ connectionString: options.connectionString, schedule: options.schedule }),
    );
  }

  async onModuleInit(): Promise<void> {
    await this.boss.start();
    this.started = true;
    this.logger.log('pg-boss started');
  }

  async onModuleDestroy(): Promise<void> {
    if (this.started) {
      await this.boss.stop();
      this.logger.log('pg-boss stopped');
    }
  }

  async enqueue<TPayload>(
    name: string,
    payload: TPayload,
    options: EnqueueOptions = {},
  ): Promise<string | null> {
    await this.ensureQueue(name);
    return this.boss.send(name, payload as object, { ...options });
  }

  async schedule<TPayload>(
    name: string,
    cron: string,
    payload: TPayload,
    options: { tz?: string } = {},
  ): Promise<void> {
    await this.ensureQueue(name);
    // Upsert: re-scheduling on every start applies changed crons and time zones.
    await this.boss.schedule(name, cron, payload as object, options);
  }

  /** Names of every schedule stored in pg-boss. */
  async scheduleNames(): Promise<string[]> {
    return (await this.boss.getSchedules()).map((s) => s.name);
  }

  async unschedule(name: string): Promise<void> {
    await this.boss.unschedule(name);
  }

  /**
   * Whether a job with this singleton key is still waiting, retrying or running
   * (state created/retry/active). pg-boss 10 has no API for this, so it reads
   * its job table directly.
   */
  async hasLiveJob(name: string, singletonKey: string): Promise<boolean> {
    await this.ensureQueue(name);
    const { rows } = await this.boss
      .getDb()
      .executeSql(
        `SELECT 1 FROM ${PGBOSS_SCHEMA}.job WHERE name = $1 AND singleton_key = $2 AND state < 'completed' LIMIT 1`,
        [name, singletonKey],
      );
    return rows.length > 0;
  }

  /** Register a consumer for a job name. */
  async register<TPayload>(handler: JobHandler<TPayload>): Promise<void> {
    await this.ensureQueue(handler.name);
    await this.boss.work<TPayload>(handler.name, { includeMetadata: true }, async (jobs) => {
      for (const job of jobs) {
        await handler.handle(job.data, { id: job.id, output: job.output });
      }
    });
    this.logger.log(`registered handler for "${handler.name}"`);
  }

  /** pg-boss v10 requires a queue (and its dead-letter queue) to exist before send/work. */
  ensureQueue(name: string): Promise<void> {
    let ready = this.ready.get(name);
    if (!ready) {
      ready = this.createWithPolicy(name);
      this.ready.set(name, ready);
      ready.catch(() => this.ready.delete(name));
    }
    return ready;
  }

  private async createWithPolicy(name: string): Promise<void> {
    const policy = queuePolicy(name);
    if (policy?.deadLetter) await this.ensureQueue(policy.deadLetter);
    // pg-boss 10.4 stores expireInSeconds (not the minutes/hours aliases) for queues.
    const options = policy && {
      retryLimit: policy.retryLimit,
      retryDelay: policy.retryDelay,
      expireInSeconds: policy.expireInMinutes ? policy.expireInMinutes * 60 : undefined,
      deadLetter: policy.deadLetter,
    };
    const defined = Object.fromEntries(
      Object.entries(options ?? {}).filter(([, v]) => v !== undefined),
    ) as Omit<PgBoss.Queue, 'name'>;
    await this.boss.createQueue(name, { name, ...defined });
    // createQueue does nothing for an existing queue; updateQueue applies a changed policy.
    if (policy) await this.boss.updateQueue(name, { name, ...defined });
  }
}
