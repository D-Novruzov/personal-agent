import { readEnvSchema, validateEnv } from '@agent/contracts';

// worker holds Gmail READ tokens only -> readEnvSchema.
export const validate = (config: Record<string, unknown>) => validateEnv(readEnvSchema, config);
