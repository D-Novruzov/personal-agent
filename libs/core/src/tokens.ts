/**
 * Dependency-injection tokens for the ports in this package.
 *
 * TypeScript interfaces are erased at runtime, so Nest needs a concrete value
 * to key a provider on. Apps bind each token to an adapter
 * (`{ provide: MAIL_READER, useClass: GmailRestMailReader }`) and consumers
 * inject by token, never by concrete class.
 */
export const MAIL_READER = Symbol('MailReader');
export const MAIL_SENDER = Symbol('MailSender');
export const MARKET_DATA = Symbol('MarketData');
export const GOOGLE_TOKENS = Symbol('GoogleTokens');
export const JOB_QUEUE = Symbol('JobQueue');
export const ACTION_REPOSITORY = Symbol('ActionRepository');
export const DEADLINE_REPOSITORY = Symbol('DeadlineRepository');
export const WATCHLIST_REPOSITORY = Symbol('WatchlistRepository');
export const SETTINGS_REPOSITORY = Symbol('SettingsRepository');
export const JOB_RUN_REPOSITORY = Symbol('JobRunRepository');
export const TOPIC_REPOSITORY = Symbol('TopicRepository');
export const BRIEF_REPOSITORY = Symbol('BriefRepository');
export const ALERT_SENT_REPOSITORY = Symbol('AlertSentRepository');
export const PUSH_SUBSCRIPTION_REPOSITORY = Symbol('PushSubscriptionRepository');
/** Where notify_user (and the send outcome) notifications go: web push. */
export const NOTIFIER = Symbol('Notifier');
/** Multi-provider: every ScheduledJob the scheduler registers (an array). */
export const SCHEDULED_JOBS = Symbol('ScheduledJobs');
