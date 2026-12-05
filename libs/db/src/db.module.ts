import { Global, Module } from '@nestjs/common';
import {
  ACTION_REPOSITORY,
  DEADLINE_REPOSITORY,
  JOB_RUN_REPOSITORY,
  SETTINGS_REPOSITORY,
  WATCHLIST_REPOSITORY,
} from '@agent/core';
import { PrismaService } from './prisma.service';
import { PrismaActionRepository } from './repositories/action.repository';
import { PrismaDeadlineRepository } from './repositories/deadline.repository';
import { PrismaJobRunRepository } from './repositories/job-run.repository';
import { PrismaSettingsRepository } from './repositories/settings.repository';
import { PrismaWatchlistRepository } from './repositories/watchlist.repository';

/**
 * Binds the repository ports (core tokens) to their Prisma implementations.
 * Consumers inject by token, never by concrete class. @Global so every app
 * module gets PrismaService + the repositories without re-importing.
 */
@Global()
@Module({
  providers: [
    PrismaService,
    { provide: ACTION_REPOSITORY, useClass: PrismaActionRepository },
    { provide: DEADLINE_REPOSITORY, useClass: PrismaDeadlineRepository },
    { provide: WATCHLIST_REPOSITORY, useClass: PrismaWatchlistRepository },
    { provide: SETTINGS_REPOSITORY, useClass: PrismaSettingsRepository },
    { provide: JOB_RUN_REPOSITORY, useClass: PrismaJobRunRepository },
  ],
  exports: [
    PrismaService,
    ACTION_REPOSITORY,
    DEADLINE_REPOSITORY,
    WATCHLIST_REPOSITORY,
    SETTINGS_REPOSITORY,
    JOB_RUN_REPOSITORY,
  ],
})
export class DbModule {}
