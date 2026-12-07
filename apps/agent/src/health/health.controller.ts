import { Controller, Get, Inject } from '@nestjs/common';
import { ACCOUNTS, GOOGLE_TOKENS, PUSH_SUBSCRIPTION_REPOSITORY } from '@agent/core';
import type { AccountKind, GoogleTokens, PushSubscriptionRepository } from '@agent/core';
import { PrismaService } from '@agent/db';
import type { HealthResponse } from '@agent/contracts';

/**
 * GET /api/health: database, which accounts can read/send (whether a grant is
 * configured — never its value) and how many devices get push notifications.
 */
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(GOOGLE_TOKENS) private readonly tokens: GoogleTokens,
    @Inject(PUSH_SUBSCRIPTION_REPOSITORY) private readonly subscriptions: PushSubscriptionRepository,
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
      return {
        status: 'ok',
        db: 'up',
        accounts,
        push: { configured: Boolean(process.env.VAPID_PUBLIC_KEY), subscriptions },
      };
    } catch {
      return { status: 'degraded', db: 'down', accounts };
    }
  }
}
