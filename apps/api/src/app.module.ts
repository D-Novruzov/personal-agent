import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';
import { DbModule } from '@agent/db';
import { QueueModule } from '@agent/queue';
import { validate } from './config/env';
import { HealthController } from './health/health.controller';
import { JobsController } from './jobs/jobs.controller';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env.app', '.env'],
      validate,
    }),
    LoggerModule.forRoot({
      pinoHttp: { level: process.env.LOG_LEVEL ?? 'info' },
    }),
    DbModule,
    QueueModule,
  ],
  controllers: [HealthController, JobsController],
})
export class AppModule {}
