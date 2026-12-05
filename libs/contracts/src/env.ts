import { z } from 'zod';

// Validate configuration at the process edge. DATABASE_URL is required now;
// everything else is an optional placeholder until the feature that needs it
// lands. Each service validates against its own schema at startup.

const common = {
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  CLAUDE_CODE_OAUTH_TOKEN: z.string().optional(),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
};

/** api / worker: Gmail READ tokens only. */
export const readEnvSchema = z.object({
  ...common,
  GMAIL_PERSONAL_READ_REFRESH_TOKEN: z.string().optional(),
  GMAIL_UNIVERSITY_READ_REFRESH_TOKEN: z.string().optional(),
  FINNHUB_API_KEY: z.string().optional(),
});

/** sender: Gmail SEND tokens only. */
export const senderEnvSchema = z.object({
  ...common,
  GMAIL_PERSONAL_SEND_REFRESH_TOKEN: z.string().optional(),
  GMAIL_UNIVERSITY_SEND_REFRESH_TOKEN: z.string().optional(),
});

export type ReadEnv = z.infer<typeof readEnvSchema>;
export type SenderEnv = z.infer<typeof senderEnvSchema>;

/**
 * Parse and validate raw env against a schema. Throws an Error listing every
 * problem (suitable for a NestJS ConfigModule `validate` function).
 */
export function validateEnv<T extends z.ZodTypeAny>(schema: T, raw: unknown): z.infer<T> {
  const result = schema.safeParse(raw);
  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return result.data;
}
