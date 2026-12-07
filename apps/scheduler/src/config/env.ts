import { schedulerEnvSchema, validateEnv, type SchedulerEnv } from '@agent/contracts';

// The scheduler only needs Postgres. It holds NO Claude, Gmail or market credentials.
export const validate = (config: Record<string, unknown>) =>
  validateEnv(schedulerEnvSchema, config);

/** DI token for the validated scheduler config (APP_TZ, crons). */
export const SCHEDULER_CONFIG = Symbol('SchedulerConfig');
export type SchedulerConfig = Pick<
  SchedulerEnv,
  'APP_TZ' | 'MORNING_BRIEF_CRON' | 'DAILY_ALERTS_CRON'
>;

/** Validated scheduler env with defaults applied (time zone, cron expressions). */
export function schedulerEnv(): SchedulerEnv {
  return validate(process.env);
}
