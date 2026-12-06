import { schedulerEnvSchema, validateEnv } from '@agent/contracts';

// The scheduler only needs Postgres. It holds NO Claude, Gmail or market credentials.
export const validate = (config: Record<string, unknown>) =>
  validateEnv(schedulerEnvSchema, config);
