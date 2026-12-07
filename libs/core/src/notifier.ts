/** Which app screen a notification opens when tapped. */
export type NotificationScreen = 'dashboard' | 'brief' | 'approvals' | 'deadlines';

export interface Notification {
  title: string;
  body: string;
  screen?: NotificationScreen;
}

/** What actually happened, so tools can report it truthfully. */
export interface NotifyResult {
  /** Devices the push service accepted the notification for. */
  delivered: number;
  /** Subscriptions that existed when sending (gone ones are removed). */
  subscriptions: number;
}

/** Port: notifications to the user's devices (web push). */
export interface Notifier {
  notify(notification: Notification): Promise<NotifyResult>;
}

/** "sent to 2 device(s)" / "no devices subscribed" / "push failed on all 2 device(s)". */
export function describeDelivery(result: NotifyResult): string {
  if (result.subscriptions === 0) return 'no devices subscribed';
  if (result.delivered === 0) return `push failed on all ${result.subscriptions} device(s)`;
  return `sent to ${result.delivered} device(s)`;
}
