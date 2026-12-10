import { DynamicModule, Module } from '@nestjs/common';
import { SCHEDULED_JOBS } from '@agent/core';
import { DailyAlertsJob } from './daily-alerts.job';
import { MorningBriefJob } from './morning-brief.job';
import { TICK_CONFIG, type TickConfig } from './tick-config';
import { TickRunner } from './tick-runner';

/** Every ScheduledJob. A new job = a new class + one entry here. */
export const TICK_JOBS = [MorningBriefJob, DailyAlertsJob];

/**
 * The tick jobs and their runner. The scheduler schedules and runs them; the
 * agent imports the same module so its admin run-tick endpoint (and "Run
 * alerts now") use exactly the same code. Needs JOB_QUEUE (QueueModule) and
 * the repositories (DbModule) from the importing app.
 */
@Module({})
export class TicksModule {
  static forRoot(config: () => TickConfig): DynamicModule {
    return {
      module: TicksModule,
      // Global: the agent's admin and alerts controllers inject TickRunner / DailyAlertsJob.
      global: true,
      providers: [
        { provide: TICK_CONFIG, useFactory: config },
        ...TICK_JOBS,
        // Multi-provider: every job as one array.
        { provide: SCHEDULED_JOBS, useFactory: (...jobs: unknown[]) => jobs, inject: TICK_JOBS },
        TickRunner,
      ],
      exports: [TICK_CONFIG, SCHEDULED_JOBS, TickRunner, ...TICK_JOBS],
    };
  }
}
