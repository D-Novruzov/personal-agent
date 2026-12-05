import { Global, Module } from '@nestjs/common';
import { JOB_QUEUE } from '@agent/core';
import { PgBossQueue } from './pg-boss-queue';

/**
 * Provides a single pg-boss instance, exposed two ways:
 *   - as the JOB_QUEUE port (enqueue/schedule) for api,
 *   - as the concrete PgBossQueue (adds register) for the worker.
 * Reads DATABASE_URL from the already-validated process env.
 */
@Global()
@Module({
  providers: [
    {
      provide: PgBossQueue,
      useFactory: () => new PgBossQueue(process.env.DATABASE_URL as string),
    },
    { provide: JOB_QUEUE, useExisting: PgBossQueue },
  ],
  exports: [PgBossQueue, JOB_QUEUE],
})
export class QueueModule {}
