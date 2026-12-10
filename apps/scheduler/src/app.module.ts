import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';
import { DbModule } from '@agent/db';
import { QueueModule, TicksModule } from '@agent/queue';
import { tickConfig, validate } from './config/env';
import { SchedulerService } from './scheduler.service';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env.scheduler', '.env'], validate }),
    LoggerModule.forRoot({ pinoHttp: { level: process.env.LOG_LEVEL ?? 'info' } }),
    DbModule,
    // Only the scheduler runs pg-boss's cron monitor.
    QueueModule.forRoot({ schedule: true }),
    // The tick jobs (shared with the agent's admin run-tick endpoint).
    TicksModule.forRoot(tickConfig),
  ],
  providers: [SchedulerService],
})
export class AppModule {}
