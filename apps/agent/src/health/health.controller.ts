import { Controller, Get, Inject } from '@nestjs/common';
import {
  ACCOUNTS,
  GOOGLE_TOKENS,
  JOB_RUN_REPOSITORY,
  PUSH_SUBSCRIPTION_REPOSITORY,
} from '@agent/core';
import type {
  AccountKind,
  GoogleTokens,
  JobRunRepository,
  PushSubscriptionRepository,
} from '@agent/core';
import { PrismaService } from '@agent/db';
import { PgBossQueue, SCHEDULER_SELF_CHECK } from '@agent/queue';
import type { HealthResponse } from '@agent/contracts';

/**
 * GET /api/health: database, which accounts can read/send (whether a grant is
 * configured — never its value), how many devices get push notifications, and
 * the pg-boss self-checks of this process and of the scheduler (read from its
 * JobRun row: the containers share only Postgres).
 */
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: PgBossQueue,
    @Inject(GOOGLE_TOKENS) private readonly tokens: GoogleTokens,
    @Inject(PUSH_SUBSCRIPTION_REPOSITORY)
    private readonly subscriptions: PushSubscriptionRepository,
    @Inject(JOB_RUN_REPOSITORY) private readonly jobRuns: JobRunRepository,
  ) {}

  @Get()
  async health(): Promise<HealthResponse> {
    const accounts = Object.fromEntries(
      ACCOUNTS.map((a: AccountKind) => [
        a,
        { read: this.tokens.isConfigured(a, 'read'), send: this.tokens.isConfigured(a, 'send') },
      ]),
    ) as NonNullable<HealthResponse['accounts']>;
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      const subscriptions = (await this.subscriptions.list()).length;
      const own = this.queue.selfCheckResult();
      const last = await this.jobRuns.lastRun(SCHEDULER_SELF_CHECK);
      const queue: NonNullable<HealthResponse['queue']> = {
        // Before the check ran (startup), report it as passing nothing: not ok.
        agent: own
          ? { ok: own.ok, problems: own.problems }
          : { ok: false, problems: ['not run yet'] },
        scheduler: {
          status:
            last?.status === 'SUCCEEDED' ? 'ok' : last?.status === 'FAILED' ? 'failed' : 'unknown',
          error: last?.error ?? null,
          checkedAt: last?.startedAt.toISOString() ?? null,
        },
      };
      const healthy = queue.agent.ok && queue.scheduler.status !== 'failed';
      return {
        status: healthy ? 'ok' : 'degraded',
        db: 'up',
        accounts,
        push: { configured: Boolean(process.env.VAPID_PUBLIC_KEY), subscriptions },
        queue,
      };
    } catch {
      return { status: 'degraded', db: 'down', accounts };
    }
  }
}
