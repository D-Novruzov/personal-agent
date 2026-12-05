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

/** POST /api/brief/run → enqueues a brief job, returns its id. */
export const runBriefResponseSchema = z.object({
  jobId: z.string(),
});
export type RunBriefResponse = z.infer<typeof runBriefResponseSchema>;

// ---- POST /api/chat (SSE stream) -------------------------------------------

export const chatRequestSchema = z.object({
  message: z.string().min(1),
  sessionId: z.string().optional(),
  /** True when the message came from speech input (mic). */
  voiceMode: z.boolean(),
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

export type ChatTokenEvent = z.infer<typeof chatTokenEventSchema>;
export type ChatToolEvent = z.infer<typeof chatToolEventSchema>;
export type ChatDoneEvent = z.infer<typeof chatDoneEventSchema>;
export type ChatErrorEvent = z.infer<typeof chatErrorEventSchema>;

/** Discriminated union of the parsed SSE events (post-parse, client-side). */
export type ChatEvent =
  | { type: 'token'; data: ChatTokenEvent }
  | { type: 'tool'; data: ChatToolEvent }
  | { type: 'done'; data: ChatDoneEvent }
  | { type: 'error'; data: ChatErrorEvent };

/** Maps an SSE `event:` name to the schema that validates its `data:`. */
export const chatEventSchemas = {
  token: chatTokenEventSchema,
  tool: chatToolEventSchema,
  done: chatDoneEventSchema,
  error: chatErrorEventSchema,
} as const;

// ---- GET /api/actions , PATCH/approve/reject -------------------------------

export const actionStatusSchema = z.enum([
  'PENDING',
  'APPROVED',
  'REJECTED',
  'SENT',
  'FAILED',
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
});
export type Action = z.infer<typeof actionSchema>;

export const actionListSchema = z.array(actionSchema);

/** PATCH /api/actions/:id body — edit payload (only allowed while PENDING). */
export const updateActionRequestSchema = z.object({
  payload: emailActionPayloadSchema,
});
export type UpdateActionRequest = z.infer<typeof updateActionRequestSchema>;

// ---- GET/PUT /api/settings -------------------------------------------------

export const settingsSchema = z.object({
  /** 24h "HH:mm" when the daily brief is generated. */
  briefTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'expected HH:mm'),
  /** Days of week the brief runs: 0=Sun … 6=Sat. */
  briefDays: z.array(z.number().int().min(0).max(6)),
  /** Default % drop that triggers a watchlist alert. */
  alertDropPctDefault: z.number().min(0).max(100),
  /** Hours before a deadline to start warning. */
  deadlineWarningHours: z.number().int().min(0),
  /** BCP-47 tag used by speech synthesis/recognition, e.g. "en-US". */
  voiceLanguage: z.string(),
});
export type Settings = z.infer<typeof settingsSchema>;

// ---- GET/POST/DELETE /api/watchlist ----------------------------------------

export const watchlistItemSchema = z.object({
  ticker: z.string().min(1),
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
  account: accountSchema,
  status: deadlineStatusSchema,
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

/** The `screen` a push notification deep-links to when tapped. */
export const pushScreenSchema = z.enum(['brief', 'approvals', 'deadlines']);
export type PushScreen = z.infer<typeof pushScreenSchema>;

export const okResponseSchema = z.object({ ok: z.boolean() });
export type OkResponse = z.infer<typeof okResponseSchema>;

// ---- GET /api/health -------------------------------------------------------
// (healthResponseSchema is defined in ./dto and re-exported from the index.)
