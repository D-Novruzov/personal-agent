import { agentEnvSchema, validateEnv } from '@agent/contracts';

// The agent container holds Claude + Gmail (read AND send) + market credentials.
// Missing values fail startup; ANTHROPIC_API_KEY being set fails startup.
export const validate = (config: Record<string, unknown>) => validateEnv(agentEnvSchema, config);
