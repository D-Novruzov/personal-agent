/**
 * Dependency-injection tokens for the ports above. Apps bind these to concrete
 * adapters in their modules and inject by token (@Inject(MAIL_READER)), never
 * by concrete class — keeping the dependency direction pointing at libs/core.
 */
export const MAIL_READER = Symbol('MailReader');
export const MAIL_SENDER = Symbol('MailSender');
export const MARKET_DATA_PROVIDER = Symbol('MarketDataProvider');
export const JOB_QUEUE = Symbol('JobQueue');
export const ACTION_REPOSITORY = Symbol('ActionRepository');
export const DEADLINE_REPOSITORY = Symbol('DeadlineRepository');
export const WATCHLIST_REPOSITORY = Symbol('WatchlistRepository');
export const SETTINGS_REPOSITORY = Symbol('SettingsRepository');
export const JOB_RUN_REPOSITORY = Symbol('JobRunRepository');
export const EXECUTOR_REGISTRY = Symbol('ExecutorRegistry');
