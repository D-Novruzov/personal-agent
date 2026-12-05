import { join } from 'node:path';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ServeStaticModule } from '@nestjs/serve-static';
import { LoggerModule } from 'nestjs-pino';
import { DbModule } from '@agent/db';
import { QueueModule } from '@agent/queue';
import { validate } from './config/env';
import { HealthController } from './health/health.controller';
import { JobsController } from './jobs/jobs.controller';

// Where the built PWA (apps/web/dist) lives. In Docker it is copied to
// /app/public (WEB_DIST_PATH); in local dev it is the workspace build output.
const WEB_DIST =
  process.env.WEB_DIST_PATH ?? join(process.cwd(), 'apps', 'web', 'dist');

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
    // Serve the PWA at "/" with SPA fallback, but never shadow the API:
    // requests under /api are excluded so they hit controllers (or 404).
    ServeStaticModule.forRoot({
      rootPath: WEB_DIST,
      exclude: ['/api/{*splat}'],
      serveStaticOptions: { fallthrough: true },
    }),
    DbModule,
    QueueModule,
  ],
  controllers: [HealthController, JobsController],
})
export class AppModule {}
