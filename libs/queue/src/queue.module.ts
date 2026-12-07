import { DynamicModule, Global, Module } from '@nestjs/common';
import { JOB_QUEUE } from '@agent/core';
import { PgBossQueue } from './pg-boss-queue';

/**
 * Provides a single pg-boss instance, exposed two ways:
 *   - as the JOB_QUEUE port (enqueue/schedule),
 *   - as the concrete PgBossQueue (adds register) for job consumers.
 * Reads DATABASE_URL from the already-validated process env.
 *
 * `schedule`: whether this process runs pg-boss's cron monitor. Only the
 * scheduler passes true; the agent only consumes jobs.
 */
@Global()
@Module({})
export class QueueModule {
  static forRoot(options: { schedule: boolean }): DynamicModule {
    return {
      module: QueueModule,
      providers: [
        {
          provide: PgBossQueue,
          useFactory: () =>
            PgBossQueue.connect({
              connectionString: process.env.DATABASE_URL as string,
              schedule: options.schedule,
            }),
        },
        { provide: JOB_QUEUE, useExisting: PgBossQueue },
      ],
      exports: [PgBossQueue, JOB_QUEUE],
    };
  }
}
