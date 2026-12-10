import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { registerNoCache } from './no-cache';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, new FastifyAdapter(), {
    bufferLogs: true,
  });
  app.useLogger(app.get(Logger));
  registerNoCache(app.getHttpAdapter().getInstance());
  app.setGlobalPrefix('api');
  app.enableShutdownHooks();

  const port = Number(process.env.PORT ?? 3000);
  // 0.0.0.0 inside the container; compose publishes it on 127.0.0.1 only.
  await app.listen({ port, host: '0.0.0.0' });
  app.get(Logger).log(`agent listening on :${port}`);
}

void bootstrap();
