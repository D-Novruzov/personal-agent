import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Post,
} from '@nestjs/common';
import { describeDelivery, NOTIFIER, PUSH_SUBSCRIPTION_REPOSITORY } from '@agent/core';
import type { Notifier, PushSubscriptionRepository } from '@agent/core';
import {
  AGENT_NAME,
  pushSubscriptionSchema,
  pushUnsubscribeSchema,
  type OkResponse,
  type PushTestResponse,
} from '@agent/contracts';

@Controller('push')
export class PushController {
  constructor(
    @Inject(PUSH_SUBSCRIPTION_REPOSITORY) private readonly subscriptions: PushSubscriptionRepository,
    @Inject(NOTIFIER) private readonly notifier: Notifier,
  ) {}

  /** GET /api/push/public-key: the VAPID public key the browser subscribes with. */
  @Get('public-key')
  publicKey(): { publicKey: string } {
    // Validated as required at startup (agentEnvSchema).
    return { publicKey: process.env.VAPID_PUBLIC_KEY ?? '' };
  }

  /** POST /api/push/subscribe: store (or refresh) this browser's subscription. */
  @Post('subscribe')
  @HttpCode(200)
  async subscribe(@Body() body: unknown): Promise<OkResponse> {
    const parsed = pushSubscriptionSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    const { endpoint, keys } = parsed.data;
    await this.subscriptions.upsert({ endpoint, p256dh: keys.p256dh, auth: keys.auth });
    return { ok: true };
  }

  /** DELETE /api/push/subscribe {endpoint}: forget this browser. */
  @Delete('subscribe')
  async unsubscribe(@Body() body: unknown): Promise<OkResponse> {
    const parsed = pushUnsubscribeSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return { ok: await this.subscriptions.remove(parsed.data.endpoint) };
  }

  /** POST /api/push/test: a test notification to every subscribed device. */
  @Post('test')
  @HttpCode(200)
  async test(): Promise<PushTestResponse> {
    const result = await this.notifier.notify({
      title: `${AGENT_NAME} test`,
      body: 'Notifications work ✓ შეტყობინებები მუშაობს',
      screen: 'dashboard',
    });
    return { result: describeDelivery(result), ...result };
  }
}
