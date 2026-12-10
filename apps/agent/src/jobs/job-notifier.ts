import { Inject, Injectable, Logger } from '@nestjs/common';
import { appTimeZone } from '@agent/agent';
import { ALERT_SENT_REPOSITORY, describeDelivery, localDate, NOTIFIER } from '@agent/core';
import type { AlertSentRepository, Notification, Notifier, NotifyResult } from '@agent/core';

/** "sent to 2 device(s)" or "push failed: no devices subscribed" — for JobRun.outcome. */
export function deliveryOutcome(result: NotifyResult): string {
  return result.delivered > 0
    ? describeDelivery(result)
    : `push failed: ${describeDelivery(result)}`;
}

/**
 * Pushes that job consumers send themselves, in code (the agent only writes
 * wording). `once()` de-duplicates per AlertSent key and local day (APP_TZ),
 * like notify_user: a key is recorded only when a device accepted the push, so
 * a failed delivery is tried again by a later run. Never throws: the outcome
 * is returned as text for the JobRun row.
 */
@Injectable()
export class JobNotifier {
  private readonly logger = new Logger(JobNotifier.name);
  private readonly timeZone = appTimeZone(process.env);

  constructor(
    @Inject(NOTIFIER) private readonly notifier: Notifier,
    @Inject(ALERT_SENT_REPOSITORY) private readonly alertsSent: AlertSentRepository,
  ) {}

  async once(key: string, notification: Notification, now: Date = new Date()): Promise<string> {
    const today = localDate(now, this.timeZone);
    try {
      if ((await this.alertsSent.sentOn([key], today)).length > 0) {
        return `already notified today (${key})`;
      }
      const result = await this.notifier.notify(notification);
      if (result.delivered > 0) await this.alertsSent.record([key], today);
      const outcome = deliveryOutcome(result);
      this.logger.log(`"${notification.title}": ${outcome}`);
      return outcome;
    } catch (err) {
      const outcome = `push failed: ${err instanceof Error ? err.message : String(err)}`;
      this.logger.error(`"${notification.title}": ${outcome}`);
      return outcome.slice(0, 300);
    }
  }
}
