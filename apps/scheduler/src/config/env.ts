import { schedulerEnvSchema, validateEnv, type SchedulerEnv } from '@agent/contracts';

// The scheduler only needs Postgres. It holds NO Claude, Gmail or market credentials.
export const validate = (config: Record<string, unknown>) =>
  validateEnv(schedulerEnvSchema, config);

let cached: SchedulerEnv | undefined;

/** Validated scheduler env with defaults applied (time zone, cron expressions). */
export function schedulerEnv(): SchedulerEnv {
  cached ??= validate(process.env);
  return cached;
}
