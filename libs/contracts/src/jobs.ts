import { z } from 'zod';

// Job payload schemas. Producers validate before enqueueing; the agent's
// consumers validate on receipt. Job *names* live in libs/queue (JOB_NAMES).

/** run-brief: morning brief over all enabled topics. */
export const runBriefPayloadSchema = z.object({
  trigger: z.enum(['schedule', 'manual']),
  requestedAt: z.string().datetime(),
});

const deadlineRef = z.object({ id: z.string(), title: z.string(), dueAt: z.string().datetime() });

/**
 * run-alerts: thresholds + deadlines computed by the scheduler from Settings
 * and the alert rules (DeadlineWindowRule for due, OverdueDeadlineRule for
 * overdue). Drop crossings are computed by the agent's consumer from quotes.
 */
export const runAlertsPayloadSchema = z.object({
  /** "manual": POST /api/alerts/run ("Run alerts now"). Default for jobs queued before this field. */
  trigger: z.enum(['schedule', 'manual']).default('schedule'),
  requestedAt: z.string().datetime(),
  dropAlert: z.object({
    defaultPct: z.number().min(0).max(100),
    overrides: z.record(z.string(), z.number().min(0).max(100)),
  }),
  deadlineWarningHours: z.number().int().min(0),
  dueDeadlines: z.array(deadlineRef),
  /** OPEN deadlines past due by up to 7 days. Default [] for jobs queued before this field. */
  overdueDeadlines: z.array(deadlineRef).default([]),
});

/** execute-approved-action: enqueued only by POST /actions/:id/approve. */
export const executeApprovedActionPayloadSchema = z.object({
  actionId: z.string().uuid(),
});

/**
 * notify-failure: a scheduler tick failed for good (after its last retry). The
 * scheduler holds no push keys, so it enqueues this and the agent sends the push.
 */
export const notifyFailurePayloadSchema = z.object({
  /** The tick's queue name, e.g. "morning-brief". */
  job: z.string().min(1),
  /** Short reason (first line of the error). */
  reason: z.string(),
  failedAt: z.string().datetime(),
});

/** Cron tick payload (scheduler-internal). */
export const tickPayloadSchema = z.object({}).passthrough();

export type RunBriefPayload = z.infer<typeof runBriefPayloadSchema>;
export type RunAlertsPayload = z.input<typeof runAlertsPayloadSchema>;
export type ExecuteApprovedActionPayload = z.infer<typeof executeApprovedActionPayloadSchema>;
export type NotifyFailurePayload = z.infer<typeof notifyFailurePayloadSchema>;
