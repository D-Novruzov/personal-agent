import { Logger } from '@nestjs/common';
import type {
  Notification,
  Notifier,
  NotifyResult,
  PushSubscriptionRecord,
  PushSubscriptionRepository,
} from '@agent/core';
import { AGENT_NAME } from '@agent/contracts';

export interface VapidConfig {
  publicKey: string;
  privateKey: string;
  /** mailto: or https: contact the push services may use. */
  subject: string;
}

/** The web-push call this adapter makes (a hand-written fake in tests). */
export type SendPush = (
  subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
  payload: string,
  options: {
    vapidDetails: VapidConfig;
    TTL: number;
    urgency: 'high';
  },
) => Promise<unknown>;

/** Push services answer 404/410 for a subscription that no longer exists. */
const GONE = new Set([404, 410]);
/** Keep an undelivered notification for up to 12 hours (phone offline). */
const TTL_SECONDS = 12 * 60 * 60;

/**
 * NOTIFIER adapter: Web Push (VAPID) to every subscribed device.
 *
 * - Sends to all subscriptions in parallel and reports how many accepted it.
 * - A 404/410 means the browser dropped the subscription: the row is deleted.
 * - Logs the push service's host and status only, never keys.
 */
export class WebPushNotifier implements Notifier {
  private readonly logger = new Logger(WebPushNotifier.name);

  constructor(
    private readonly subscriptions: PushSubscriptionRepository,
    private readonly vapid: VapidConfig,
    private readonly sendPush: SendPush,
  ) {}

  async notify(n: Notification): Promise<NotifyResult> {
    const subs = await this.subscriptions.list();
    const payload = JSON.stringify({
      title: n.title || AGENT_NAME,
      body: n.body,
      screen: n.screen ?? 'dashboard',
    });
    const results = await Promise.all(subs.map((s) => this.deliver(s, payload)));
    const delivered = results.filter(Boolean).length;
    this.logger.log(`push "${n.title}": ${delivered}/${subs.length} device(s)`);
    return { delivered, subscriptions: subs.length };
  }

  private async deliver(sub: PushSubscriptionRecord, payload: string): Promise<boolean> {
    try {
      await this.sendPush(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        payload,
        { vapidDetails: this.vapid, TTL: TTL_SECONDS, urgency: 'high' },
      );
      return true;
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      const host = safeHost(sub.endpoint);
      if (status && GONE.has(status)) {
        await this.subscriptions.remove(sub.endpoint);
        this.logger.warn(`push subscription at ${host} is gone (${status}); removed`);
      } else {
        this.logger.warn(`push to ${host} failed: ${status ?? (err as Error).message}`);
      }
      return false;
    }
  }
}

function safeHost(endpoint: string): string {
  try {
    return new URL(endpoint).host;
  } catch {
    return 'unknown host';
  }
}
