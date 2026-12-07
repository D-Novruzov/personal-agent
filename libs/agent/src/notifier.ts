import { Injectable, Logger } from '@nestjs/common';

/** Where notify_user messages go. */
export interface Notifier {
  /** Where a notification actually goes, said truthfully to the agent (e.g. "server log only"). */
  readonly channel: string;
  notify(title: string, body: string): Promise<void>;
}

/** Default notifier: logs only. TODO: web push (VAPID) to the PWA. */
@Injectable()
export class LogNotifier implements Notifier {
  private readonly logger = new Logger('notify_user');
  readonly channel = 'the server log only (push to the phone is not wired yet)';

  async notify(title: string, body: string): Promise<void> {
    this.logger.log(`${title}: ${body}`);
  }
}
