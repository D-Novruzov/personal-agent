import { readEnvSchema, validateEnv } from '@agent/contracts';

// api holds Gmail READ tokens only -> readEnvSchema.
// Passed to ConfigModule.forRoot({ validate }). Throws on a bad/missing var.
export const validate = (config: Record<string, unknown>) => validateEnv(readEnvSchema, config);
