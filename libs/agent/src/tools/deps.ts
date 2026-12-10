import type {
  ActionRepository,
  AlertSentRepository,
  BriefRepository,
  DeadlineRepository,
  MailReader,
  MailSender,
  MarketData,
  Notifier,
  SettingsRepository,
  WatchlistRepository,
} from '@agent/core';
import { isReauthRequired } from '@agent/core';

/** Ports the tool handlers need. Bound to adapters by the app via DI tokens. */
export interface ToolDeps {
  mail: MailReader;
  sender: MailSender;
  market: MarketData;
  actions: ActionRepository;
  deadlines: DeadlineRepository;
  watchlist: WatchlistRepository;
  settings: SettingsRepository;
  briefs: BriefRepository;
  notifier: Notifier;
  /** notify_user de-duplication: one notification per (kind, subject, local date). */
  alertsSent: AlertSentRepository;
  /** APP_TZ: what "today" means for alert de-duplication. */
  timeZone: string;
}

/** Settings keys (the Settings table is key/value). */
export const SETTING_KEYS = {
  alertDropPctDefault: 'alertDropPctDefault',
  deadlineWarningHours: 'deadlineWarningHours',
  deadlineScanDays: 'deadlineScanDays',
  replyLanguage: 'replyLanguage',
  voiceLanguage: 'voiceLanguage',
} as const;

/** Settings-key prefix for remember/recall facts. */
export const MEMORY_PREFIX = 'memory:';

export async function numberSetting(
  settings: SettingsRepository,
  key: string,
  fallback: number,
): Promise<number> {
  const value = (await settings.get(key))?.value;
  return typeof value === 'number' ? value : fallback;
}

/** A revoked Google grant notifies the user, then propagates (classified as `auth`). */
export async function withReauth<T>(
  deps: Pick<ToolDeps, 'notifier'>,
  fn: () => Promise<T>,
): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (isReauthRequired(err)) {
      await deps.notifier.notify({
        title: 'Google re-authorisation needed',
        body: err.message,
        screen: 'dashboard',
      });
    }
    throw err;
  }
}
