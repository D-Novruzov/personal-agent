import { senderEnvSchema, validateEnv } from '@agent/contracts';

// sender is the ONLY service with Gmail SEND tokens -> senderEnvSchema.
export const validate = (config: Record<string, unknown>) => validateEnv(senderEnvSchema, config);
