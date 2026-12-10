/** DI token for the tick configuration (time zone and crons). */
export const TICK_CONFIG = Symbol('TickConfig');

/**
 * What the tick jobs need. The scheduler builds it from its validated env; the
 * agent (admin run-tick, Run alerts now) from APP_TZ and the default crons —
 * it never schedules, so its crons are unused.
 */
export interface TickConfig {
  /** IANA zone: crons, "today" for idempotency keys and the once-a-day guard. */
  APP_TZ: string;
  MORNING_BRIEF_CRON: string;
  DAILY_ALERTS_CRON: string;
}
