import { z } from 'zod';

// Configuration is validated at the process edge (ConfigModule.forRoot({ validate })).
// Each container has its own schema and only receives the secrets it needs;
// a missing value fails startup immediately.

const required = (name: string) => z.string().min(1, `${name} is required`);

/** scheduler: cron + enqueue only. No Claude, Gmail or market credentials. */
export const schedulerEnvSchema = z.object({
  DATABASE_URL: required('DATABASE_URL'),
});

/**
 * agent: HTTP API + every agent run. Holds the Claude OAuth token, Gmail
 * read AND send refresh tokens (send is gated by approval + sendGuard), and
 * the market data key.
 */
export const agentEnvSchema = z
  .object({
    DATABASE_URL: required('DATABASE_URL'),
    CLAUDE_CODE_OAUTH_TOKEN: required('CLAUDE_CODE_OAUTH_TOKEN'),
    GOOGLE_CLIENT_ID: required('GOOGLE_CLIENT_ID'),
    GOOGLE_CLIENT_SECRET: required('GOOGLE_CLIENT_SECRET'),
    GMAIL_PERSONAL_READ_REFRESH_TOKEN: required('GMAIL_PERSONAL_READ_REFRESH_TOKEN'),
    GMAIL_UNIVERSITY_READ_REFRESH_TOKEN: required('GMAIL_UNIVERSITY_READ_REFRESH_TOKEN'),
    GMAIL_PERSONAL_SEND_REFRESH_TOKEN: required('GMAIL_PERSONAL_SEND_REFRESH_TOKEN'),
    GMAIL_UNIVERSITY_SEND_REFRESH_TOKEN: required('GMAIL_UNIVERSITY_SEND_REFRESH_TOKEN'),
    FINNHUB_API_KEY: required('FINNHUB_API_KEY'),
    // Agent SDK: skills directory (SDK cwd) and optional model overrides.
    AGENT_HOME: z.string().optional(),
    AGENT_MODEL: z.string().optional(),
    AGENT_MODEL_CHAT: z.string().optional(),
    AGENT_MODEL_SCHEDULED: z.string().optional(),
    AGENT_MODEL_EXECUTE_ACTION: z.string().optional(),
    AGENT_MODEL_RESEARCHER: z.string().optional(),
    // Web push is not wired yet; optional until it is.
    VAPID_PUBLIC_KEY: z.string().optional(),
    VAPID_PRIVATE_KEY: z.string().optional(),
    // Auth is the Claude Code OAuth token only. An API key must never be set.
    ANTHROPIC_API_KEY: z
      .undefined({
        invalid_type_error: 'ANTHROPIC_API_KEY must not be set (use CLAUDE_CODE_OAUTH_TOKEN)',
      })
      .optional(),
  })
  // Keep unrelated process env (PATH, HOME, ...) out of the typed config.
  .strip();

export type SchedulerEnv = z.infer<typeof schedulerEnvSchema>;
export type AgentEnv = z.infer<typeof agentEnvSchema>;

/**
 * Parse and validate raw env against a schema. Throws an Error listing every
 * problem by variable NAME — values are never included in the message.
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
