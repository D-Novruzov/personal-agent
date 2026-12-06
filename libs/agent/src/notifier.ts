import { Injectable, Logger } from '@nestjs/common';

/** Where notify_user messages go. */
export interface Notifier {
  notify(title: string, body: string): Promise<void>;
}

/** Default notifier: logs only. TODO: web push (VAPID) to the PWA. */
@Injectable()
export class LogNotifier implements Notifier {
  private readonly logger = new Logger('notify_user');

  async notify(title: string, body: string): Promise<void> {
    this.logger.log(`${title}: ${body}`);
  }
}
