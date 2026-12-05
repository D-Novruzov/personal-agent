import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type { JobHandler, JobQueue } from '@agent/core';
import PgBoss from 'pg-boss';

/**
 * pg-boss implementation of the JobQueue port.
 *
 * - api injects this as the JOB_QUEUE port and only calls enqueue()/schedule().
 * - worker injects the concrete class and additionally calls register() to
 *   consume jobs.
 *
 * pg-boss stores everything in its own "pgboss" schema in the same Postgres
 * database — this is the ONLY channel from api to worker.
 */
@Injectable()
export class PgBossQueue implements JobQueue, OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PgBossQueue.name);
  private readonly boss: PgBoss;
  private started = false;

  constructor(connectionString: string) {
    this.boss = new PgBoss(connectionString);
    this.boss.on('error', (err) => this.logger.error('pg-boss error', err));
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

  async enqueue<TPayload>(name: string, payload: TPayload): Promise<string | null> {
    await this.ensureQueue(name);
    return this.boss.send(name, payload as object);
  }

  async schedule<TPayload>(name: string, cron: string, payload: TPayload): Promise<void> {
    await this.ensureQueue(name);
    await this.boss.schedule(name, cron, payload as object);
  }

  /** Register a consumer for a job name (worker only). */
  async register<TPayload>(handler: JobHandler<TPayload>): Promise<void> {
    await this.ensureQueue(handler.name);
    await this.boss.work<TPayload>(handler.name, async (jobs) => {
      for (const job of jobs) {
        await handler.handle(job.data);
      }
    });
    this.logger.log(`registered handler for "${handler.name}"`);
  }

  // pg-boss v10 requires a queue to exist before send/work. Idempotent.
  private async ensureQueue(name: string): Promise<void> {
    await this.boss.createQueue(name);
  }
}
