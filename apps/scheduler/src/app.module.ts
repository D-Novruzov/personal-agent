import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';
import { SCHEDULED_JOBS } from '@agent/core';
import { DbModule } from '@agent/db';
import { QueueModule } from '@agent/queue';
import { SCHEDULER_CONFIG, schedulerEnv, validate } from './config/env';
import { DailyAlertsJob } from './jobs/daily-alerts.job';
import { MorningBriefJob } from './jobs/morning-brief.job';
import { SchedulerService } from './scheduler.service';

/** Every ScheduledJob. A new job = a new class + one entry here. */
const JOBS = [MorningBriefJob, DailyAlertsJob];

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env.scheduler', '.env'], validate }),
    LoggerModule.forRoot({ pinoHttp: { level: process.env.LOG_LEVEL ?? 'info' } }),
    DbModule,
    // Only the scheduler runs pg-boss's cron monitor.
    QueueModule.forRoot({ schedule: true }),
  ],
  providers: [
    { provide: SCHEDULER_CONFIG, useFactory: schedulerEnv },
    ...JOBS,
    // Multi-provider: SchedulerService receives every job as one array.
    { provide: SCHEDULED_JOBS, useFactory: (...jobs: unknown[]) => jobs, inject: JOBS },
    SchedulerService,
  ],
})
export class AppModule {}
