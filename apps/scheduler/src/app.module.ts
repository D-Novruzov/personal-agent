import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';
import { DbModule } from '@agent/db';
import { QueueModule } from '@agent/queue';
import { validate } from './config/env';
import { DailyAlertsJob } from './jobs/daily-alerts.job';
import { MorningBriefJob } from './jobs/morning-brief.job';
import { SchedulerService } from './scheduler.service';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env.scheduler', '.env'], validate }),
    LoggerModule.forRoot({ pinoHttp: { level: process.env.LOG_LEVEL ?? 'info' } }),
    DbModule,
    QueueModule,
  ],
  providers: [MorningBriefJob, DailyAlertsJob, SchedulerService],
})
export class AppModule {}
