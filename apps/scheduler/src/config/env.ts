import { schedulerEnvSchema, validateEnv, type SchedulerEnv } from '@agent/contracts';
import type { TickConfig } from '@agent/queue';

// The scheduler only needs Postgres. It holds NO Claude, Gmail or market credentials.
export const validate = (config: Record<string, unknown>) =>
  validateEnv(schedulerEnvSchema, config);

/** Validated scheduler env with defaults applied (time zone, cron expressions). */
export function schedulerEnv(): SchedulerEnv {
  return validate(process.env);
}

/** The tick jobs' config (APP_TZ, crons) from the validated env. */
export function tickConfig(): TickConfig {
  const { APP_TZ, MORNING_BRIEF_CRON, DAILY_ALERTS_CRON } = schedulerEnv();
  return { APP_TZ, MORNING_BRIEF_CRON, DAILY_ALERTS_CRON };
}
