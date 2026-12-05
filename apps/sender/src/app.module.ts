import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';
import { EXECUTOR_REGISTRY, ExecutorRegistry, MAIL_SENDER } from '@agent/core';
import { DbModule } from '@agent/db';
import { GmailSender } from '@agent/gmail/sender';
import { validate } from './config/env';
import { ActionListenerService } from './listener.service';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env.sender', '.env'],
      validate,
    }),
    LoggerModule.forRoot({
      pinoHttp: { level: process.env.LOG_LEVEL ?? 'info' },
    }),
    DbModule,
  ],
  providers: [
    ActionListenerService,
    // The ONLY binding of the Gmail SEND adapter in the whole system.
    { provide: MAIL_SENDER, useClass: GmailSender },
    // Strategy registry — intentionally empty in M1 (executors arrive later).
    { provide: EXECUTOR_REGISTRY, useFactory: () => new ExecutorRegistry() },
  ],
})
export class AppModule {}
