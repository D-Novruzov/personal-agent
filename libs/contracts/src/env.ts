import { z } from 'zod';

// Configuration is validated at the process edge (ConfigModule.forRoot({ validate })).
// Each container has its own schema and only receives the secrets it needs;
// a missing value fails startup immediately.

const required = (name: string) => z.string().min(1, `${name} is required`);
/** Optional with a default; an empty value (`NAME=` in an env file) counts as unset. */
const withDefault = <T extends z.ZodTypeAny>(schema: T, fallback: z.input<T>) =>
  z.preprocess((v) => (v === '' ? undefined : v), schema.default(fallback));
/** Optional; an empty value counts as unset. */
const optional = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((v) => (v === '' ? undefined : v), schema.optional());

/** VAPID "subject" when VAPID_SUBJECT is unset (push services want a mailto: or https: contact). */
export const DEFAULT_VAPID_SUBJECT = 'mailto:emzo@example.com';

const isTimeZone = (tz: string) => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

export const SCHEDULER_DEFAULTS = {
  /** IANA zone for crons, "today" (idempotency keys, catch-up) and alert de-duplication. */
  tz: 'Asia/Tbilisi',
  /** 07:30 every day. */
  morningBriefCron: '30 7 * * *',
  /** 21:00 every day. */
  dailyAlertsCron: '0 21 * * *',
} as const;

const timeZone = (name: string) =>
  z.preprocess(
    (v) => (v === '' ? undefined : v),
    z
      .string()
      .refine(isTimeZone, `${name} must be an IANA time zone, e.g. Asia/Tbilisi`)
      .optional(),
  );

/**
 * APP_TZ: the user's time zone, the same in the agent and the scheduler.
 * SCHEDULER_TZ is its old name and still read when APP_TZ is unset.
 */
const tzFields = { APP_TZ: timeZone('APP_TZ'), SCHEDULER_TZ: timeZone('SCHEDULER_TZ') };
const resolveTz = <T extends { APP_TZ?: string; SCHEDULER_TZ?: string }>({
  SCHEDULER_TZ,
  ...rest
}: T) => ({ ...rest, APP_TZ: rest.APP_TZ ?? SCHEDULER_TZ ?? SCHEDULER_DEFAULTS.tz });

/** scheduler: cron + enqueue only. No Claude, Gmail or market credentials. */
export const schedulerEnvSchema = z
  .object({
    DATABASE_URL: required('DATABASE_URL'),
    ...tzFields,
    MORNING_BRIEF_CRON: withDefault(z.string(), SCHEDULER_DEFAULTS.morningBriefCron),
    DAILY_ALERTS_CRON: withDefault(z.string(), SCHEDULER_DEFAULTS.dailyAlertsCron),
  })
  .transform(resolveTz);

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
    // Send grants are optional per account: without one, send_email for that
    // account fails with "<account> sending not configured" (GET /api/health lists them).
    GMAIL_PERSONAL_SEND_REFRESH_TOKEN: optional(z.string()),
    GMAIL_UNIVERSITY_SEND_REFRESH_TOKEN: optional(z.string()),
    FINNHUB_API_KEY: required('FINNHUB_API_KEY'),
    // get_email body limit in characters (default 4000); longer bodies are cut and marked.
    GMAIL_BODY_MAX_CHARS: z.preprocess(
      (v) => (v === '' ? undefined : v),
      z.coerce.number().int().min(500).max(20_000).optional(),
    ),
    // Agent SDK: skills directory (SDK cwd) and optional model overrides.
    AGENT_HOME: z.string().optional(),
    AGENT_MODEL: z.string().optional(),
    AGENT_MODEL_CHAT: z.string().optional(),
    AGENT_MODEL_SCHEDULED: z.string().optional(),
    AGENT_MODEL_EXECUTE_ACTION: z.string().optional(),
    AGENT_MODEL_RESEARCHER: z.string().optional(),
    // The user's time zone ("today" for alert de-duplication); same value as the scheduler's.
    ...tzFields,
    // Web push (notify_user). Generate once: pnpm -s push:keys >> .env.agent
    VAPID_PUBLIC_KEY: required('VAPID_PUBLIC_KEY'),
    VAPID_PRIVATE_KEY: required('VAPID_PRIVATE_KEY'),
    VAPID_SUBJECT: withDefault(
      z.string().regex(/^(mailto:|https:\/\/)/, 'VAPID_SUBJECT must start with mailto: or https://'),
      DEFAULT_VAPID_SUBJECT,
    ),
    // Auth is the Claude Code OAuth token only. An API key must never be set.
    ANTHROPIC_API_KEY: z
      .undefined({
        invalid_type_error: 'ANTHROPIC_API_KEY must not be set (use CLAUDE_CODE_OAUTH_TOKEN)',
      })
      .optional(),
  })
  // Keep unrelated process env (PATH, HOME, ...) out of the typed config.
  .strip()
  .transform(resolveTz);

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
