import { z } from 'zod';

// Web ↔ api HTTP contract (M6a). These schemas are the single source of truth
// for the PWA now and the api endpoints later. The web app validates every
// HTTP response against them; the api will validate its responses the same way.
// Routes live under /api/* (see each schema's doc comment).

// ---- shared enums ----------------------------------------------------------

/** Which mailbox an action/deadline belongs to. */
export const accountSchema = z.enum(['PERSONAL', 'UNIVERSITY']);
export type Account = z.infer<typeof accountSchema>;

// ---- GET /api/brief/latest , POST /api/brief/run ---------------------------

export const briefSchema = z.object({
  /** Markdown. Rendered client-side. */
  content: z.string(),
  createdAt: z.string().datetime(),
});
export type Brief = z.infer<typeof briefSchema>;

/**
 * POST /api/brief/run → enqueues a brief job. A second tap within the same
 * two-minute slot does not queue another run: status "already_running",
 * jobId null.
 */
export const runBriefResponseSchema = z.object({
  status: z.enum(['queued', 'already_running']),
  jobId: z.string().nullable(),
});
export type RunBriefResponse = z.infer<typeof runBriefResponseSchema>;

/** POST /api/alerts/run ("Run alerts now"): same 2-minute singleton as the manual brief. */
export const runAlertsResponseSchema = runBriefResponseSchema;
export type RunAlertsResponse = RunBriefResponse;

// ---- POST /api/chat (SSE stream) -------------------------------------------

/** Speech recognition language (BCP 47) for dictation. */
export const voiceLanguageSchema = z.enum(['en-US', 'ka-GE']);
export type VoiceLanguage = z.infer<typeof voiceLanguageSchema>;

/** Language of the agent's replies: "auto" = the language of the user's message. */
export const replyLanguageSchema = z.enum(['auto', 'en', 'ka']);
export type ReplyLanguage = z.infer<typeof replyLanguageSchema>;

export const chatRequestSchema = z.object({
  message: z.string().min(1),
  sessionId: z.string().optional(),
  /** True when the message came from speech input (mic), possibly corrected by hand. */
  voiceMode: z.boolean(),
  /** The dictation language, when voiceMode is true. */
  voiceLanguage: voiceLanguageSchema.optional(),
});
export type ChatRequest = z.infer<typeof chatRequestSchema>;

// Server-Sent Events emitted by POST /api/chat. The `event:` field selects the
// variant; `data:` is the JSON below. The client parses these into callbacks.
export const chatTokenEventSchema = z.object({ text: z.string() });
export const chatToolEventSchema = z.object({
  name: z.string(),
  status: z.enum(['start', 'done', 'error']),
});
export const chatDoneEventSchema = z.object({ sessionId: z.string() });
export const chatErrorEventSchema = z.object({ message: z.string() });
/** The sessionId sent could not be resumed; the reply continues in a new session. */
export const chatResetEventSchema = z.object({ message: z.string() });

export type ChatTokenEvent = z.infer<typeof chatTokenEventSchema>;
export type ChatToolEvent = z.infer<typeof chatToolEventSchema>;
export type ChatDoneEvent = z.infer<typeof chatDoneEventSchema>;
export type ChatErrorEvent = z.infer<typeof chatErrorEventSchema>;
export type ChatResetEvent = z.infer<typeof chatResetEventSchema>;

/** Discriminated union of the parsed SSE events (post-parse, client-side). */
export type ChatEvent =
  | { type: 'token'; data: ChatTokenEvent }
  | { type: 'tool'; data: ChatToolEvent }
  | { type: 'done'; data: ChatDoneEvent }
  | { type: 'error'; data: ChatErrorEvent }
  | { type: 'reset'; data: ChatResetEvent };

/** Maps an SSE `event:` name to the schema that validates its `data:`. */
export const chatEventSchemas = {
  token: chatTokenEventSchema,
  tool: chatToolEventSchema,
  done: chatDoneEventSchema,
  error: chatErrorEventSchema,
  reset: chatResetEventSchema,
} as const;

// ---- GET /api/actions , POST/PATCH/approve/reject --------------------------

export const actionStatusSchema = z.enum([
  'PENDING',
  'APPROVED',
  'REJECTED',
  'SENDING',
  'SENT',
  'FAILED',
  'UNKNOWN',
]);
export type ActionStatus = z.infer<typeof actionStatusSchema>;

export const actionTypeSchema = z.enum(['SEND_EMAIL']);
export type ActionType = z.infer<typeof actionTypeSchema>;

/**
 * Email body is PLAIN TEXT (the editor is a textarea, not rich text).
 * `replyThreadId` is set when the email is a reply to an existing thread.
 */
export const emailActionPayloadSchema = z.object({
  to: z.array(z.string().email()).min(1),
  cc: z.array(z.string().email()).optional(),
  subject: z.string(),
  body: z.string(),
  replyThreadId: z.string().optional(),
});
export type EmailActionPayload = z.infer<typeof emailActionPayloadSchema>;

export const actionSchema = z.object({
  id: z.string(),
  type: actionTypeSchema,
  account: accountSchema,
  payload: emailActionPayloadSchema,
  status: actionStatusSchema,
  createdAt: z.string().datetime(),
  /** Why it FAILED / is UNKNOWN. */
  error: z.string().nullable().optional(),
  /** Gmail message id once SENT. */
  sentMessageId: z.string().nullable().optional(),
});
export type Action = z.infer<typeof actionSchema>;

export const actionListSchema = z.array(actionSchema);

/** POST /api/actions body — create a PENDING email draft; this never sends. */
export const createActionRequestSchema = z.object({
  account: accountSchema,
  payload: emailActionPayloadSchema,
});
export type CreateActionRequest = z.infer<typeof createActionRequestSchema>;

/** PATCH /api/actions/:id body — edit payload (only allowed while PENDING). */
export const updateActionRequestSchema = z.object({
  payload: emailActionPayloadSchema,
});
export type UpdateActionRequest = z.infer<typeof updateActionRequestSchema>;

// ---- GET/PUT /api/settings -------------------------------------------------

export const settingsSchema = z.object({
  /** Default % drop that triggers a watchlist alert. */
  alertDropPctDefault: z.number().min(0).max(100),
  /** Hours before a deadline to start warning. */
  deadlineWarningHours: z.number().int().min(0),
  /** Days of UNIVERSITY inbox mail (read or unread) the brief scans for deadlines. */
  deadlineScanDays: z.number().int().min(1).max(60),
  /** Reply language in chat; scheduled runs (brief, notifications) use English for "auto". */
  replyLanguage: replyLanguageSchema,
  /** Speech recognition language for the mic. */
  voiceLanguage: voiceLanguageSchema,
});
export type Settings = z.infer<typeof settingsSchema>;

/** PUT /api/settings body: any subset; omitted settings keep their value. Returns all settings. */
export const settingsUpdateSchema = settingsSchema.partial();
export type SettingsUpdate = z.infer<typeof settingsUpdateSchema>;

// ---- GET/POST/DELETE /api/watchlist ----------------------------------------

export const watchlistItemSchema = z.object({
  ticker: z.string().trim().min(1),
  /** Per-ticker override of alertDropPctDefault. */
  dropAlertPct: z.number().min(0).max(100).optional(),
});
export type WatchlistItem = z.infer<typeof watchlistItemSchema>;

export const watchlistSchema = z.array(watchlistItemSchema);

// ---- GET /api/deadlines , PATCH /api/deadlines/:id -------------------------

export const deadlineStatusSchema = z.enum(['UPCOMING', 'DONE', 'DISMISSED']);
export type DeadlineStatus = z.infer<typeof deadlineStatusSchema>;

export const deadlineSchema = z.object({
  id: z.string(),
  title: z.string(),
  dueAt: z.string().datetime(),
  account: accountSchema.nullable(),
  status: deadlineStatusSchema,
  /** E.g. "time uncertain: 18:00 vs 20:00". */
  note: z.string().nullable().optional(),
});
export type Deadline = z.infer<typeof deadlineSchema>;

export const deadlineListSchema = z.array(deadlineSchema);

export const updateDeadlineRequestSchema = z.object({
  status: deadlineStatusSchema,
});
export type UpdateDeadlineRequest = z.infer<typeof updateDeadlineRequestSchema>;

// ---- POST /api/push/subscribe ----------------------------------------------

/** A browser PushSubscription serialized via `subscription.toJSON()`. */
export const pushSubscriptionSchema = z.object({
  endpoint: z.string().url(),
  expirationTime: z.number().nullable().optional(),
  keys: z.object({
    p256dh: z.string(),
    auth: z.string(),
  }),
});
export type PushSubscription = z.infer<typeof pushSubscriptionSchema>;

/** DELETE /api/push/subscribe body. */
export const pushUnsubscribeSchema = z.object({ endpoint: z.string().url() });
export type PushUnsubscribe = z.infer<typeof pushUnsubscribeSchema>;

/** GET /api/push/public-key: the VAPID public key (base64url) the browser subscribes with. */
export const pushPublicKeySchema = z.object({ publicKey: z.string().min(1) });

/** POST /api/push/test: what happened, e.g. "sent to 2 device(s)" / "no devices subscribed". */
export const pushTestResponseSchema = z.object({
  result: z.string(),
  delivered: z.number().int(),
  subscriptions: z.number().int(),
});
export type PushTestResponse = z.infer<typeof pushTestResponseSchema>;

/** The `screen` a push notification deep-links to when tapped. */
export const pushScreenSchema = z.enum(['dashboard', 'brief', 'approvals', 'deadlines']);
export type PushScreen = z.infer<typeof pushScreenSchema>;

export const okResponseSchema = z.object({ ok: z.boolean() });
export type OkResponse = z.infer<typeof okResponseSchema>;

// ---- GET /api/jobs/recent -------------------------------------------------

/** One job run: a scheduler tick (morning-brief, daily-alerts) or an agent consumer (run-brief, …). */
export const jobRunSchema = z.object({
  name: z.string(),
  status: z.enum(['RUNNING', 'SUCCEEDED', 'FAILED']),
  startedAt: z.string().datetime(),
  finishedAt: z.string().datetime().nullable(),
  /** finishedAt − startedAt; null while running. */
  durationMs: z.number().int().nullable(),
  error: z.string().nullable(),
  /**
   * What the run produced. Agent runs: the notification outcome ("sent to 1
   * device(s)", "nothing to notify", "push failed: …"); ticks: what they enqueued.
   */
  outcome: z.string().nullable(),
});
export type JobRunDto = z.infer<typeof jobRunSchema>;
export const jobRunListSchema = z.array(jobRunSchema);

// ---- GET /api/health -------------------------------------------------------
// (healthResponseSchema is defined in ./dto and re-exported from the index.)
