import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';
import { DbModule } from '@agent/db';
import { QueueModule } from '@agent/queue';
import { validate } from './config/env';
import { PingJobHandler } from './jobs/ping.handler';
import { HeartbeatJobHandler } from './jobs/heartbeat.handler';
import { WorkerService } from './worker.service';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env.worker', '.env'],
      validate,
    }),
    LoggerModule.forRoot({
      pinoHttp: { level: process.env.LOG_LEVEL ?? 'info' },
    }),
    DbModule,
    QueueModule,
  ],
  providers: [PingJobHandler, HeartbeatJobHandler, WorkerService],
})
export class AppModule {}
