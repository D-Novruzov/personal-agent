import { Global, Module } from '@nestjs/common';
import {
  ACTION_REPOSITORY,
  BRIEF_REPOSITORY,
  DEADLINE_REPOSITORY,
  JOB_RUN_REPOSITORY,
  SETTINGS_REPOSITORY,
  TOPIC_REPOSITORY,
  WATCHLIST_REPOSITORY,
} from '@agent/core';
import { PrismaService } from './prisma.service';
import { PrismaActionRepository } from './repositories/action.repository';
import { PrismaBriefRepository } from './repositories/brief.repository';
import { PrismaDeadlineRepository } from './repositories/deadline.repository';
import { PrismaJobRunRepository } from './repositories/job-run.repository';
import { PrismaSettingsRepository } from './repositories/settings.repository';
import { PrismaTopicRepository } from './repositories/topic.repository';
import { PrismaWatchlistRepository } from './repositories/watchlist.repository';

/** Binds every repository port (token from libs/core) to its Prisma adapter. */
@Global()
@Module({
  providers: [
    PrismaService,
    { provide: ACTION_REPOSITORY, useClass: PrismaActionRepository },
    { provide: DEADLINE_REPOSITORY, useClass: PrismaDeadlineRepository },
    { provide: WATCHLIST_REPOSITORY, useClass: PrismaWatchlistRepository },
    { provide: SETTINGS_REPOSITORY, useClass: PrismaSettingsRepository },
    { provide: JOB_RUN_REPOSITORY, useClass: PrismaJobRunRepository },
    { provide: TOPIC_REPOSITORY, useClass: PrismaTopicRepository },
    { provide: BRIEF_REPOSITORY, useClass: PrismaBriefRepository },
  ],
  exports: [
    PrismaService,
    ACTION_REPOSITORY,
    DEADLINE_REPOSITORY,
    WATCHLIST_REPOSITORY,
    SETTINGS_REPOSITORY,
    JOB_RUN_REPOSITORY,
    TOPIC_REPOSITORY,
    BRIEF_REPOSITORY,
  ],
})
export class DbModule {}
