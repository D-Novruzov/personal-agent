import { join } from 'node:path';
import { Module, RequestMethod } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ServeStaticModule } from '@nestjs/serve-static';
import { LoggerModule } from 'nestjs-pino';
import { DbModule } from '@agent/db';
import { SCHEDULER_DEFAULTS } from '@agent/contracts';
import { appTimeZone } from '@agent/agent';
import { QueueModule, TicksModule } from '@agent/queue';
import { AdminModule } from './admin/admin.module';
import { AlertsModule } from './alerts/alerts.module';
import { ActionsModule } from './actions/actions.module';
import { AdaptersModule } from './adapters/adapters.module';
import { BriefModule } from './brief/brief.module';
import { ChatModule } from './chat/chat.module';
import { validate } from './config/env';
import { HealthController } from './health/health.controller';
import { JobsModule } from './jobs/jobs.module';
import { PushModule } from './push/push.module';
import { DeadlinesModule } from './deadlines/deadlines.module';
import { SettingsModule } from './settings/settings.module';
import { WatchlistModule } from './watchlist/watchlist.module';

// Where the built PWA (apps/web/dist) lives. In Docker it is copied to
// /app/public (WEB_DIST_PATH); in local dev it is the workspace build output.
const WEB_DIST = process.env.WEB_DIST_PATH ?? join(process.cwd(), 'apps', 'web', 'dist');

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env.agent', '.env'], validate }),
    LoggerModule.forRoot({
      // Named wildcard (path-to-regexp v8); the default '*' triggers a legacy-route warning.
      forRoutes: [{ path: '{*splat}', method: RequestMethod.ALL }],
      pinoHttp: {
        level: process.env.LOG_LEVEL ?? 'info',
        // Never log credentials that might ride on a request.
        redact: ['req.headers.authorization', 'req.headers.cookie'],
      },
    }),
    // Serve the PWA at "/" with SPA fallback; /api/* always hits controllers.
    ServeStaticModule.forRoot({
      rootPath: WEB_DIST,
      exclude: ['/api/{*splat}'],
      serveStaticOptions: { fallthrough: true },
    }),
    DbModule,
    QueueModule.forRoot({ schedule: false }),
    // The scheduler's tick jobs, for POST /api/admin/run-tick/:job. The agent never schedules them.
    TicksModule.forRoot(() => ({
      APP_TZ: appTimeZone(process.env),
      MORNING_BRIEF_CRON: SCHEDULER_DEFAULTS.morningBriefCron,
      DAILY_ALERTS_CRON: SCHEDULER_DEFAULTS.dailyAlertsCron,
    })),
    AdaptersModule,
    ChatModule,
    BriefModule,
    AlertsModule,
    ActionsModule,
    DeadlinesModule,
    SettingsModule,
    WatchlistModule,
    JobsModule,
    PushModule,
    AdminModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
