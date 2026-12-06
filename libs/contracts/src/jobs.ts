import { z } from 'zod';

// Job payload schemas. Producers validate before enqueueing; the agent's
// consumers validate on receipt. Job *names* live in libs/queue (JOB_NAMES).

/** run-brief: morning brief over all enabled topics. */
export const runBriefPayloadSchema = z.object({
  trigger: z.enum(['schedule', 'manual']),
  requestedAt: z.string().datetime(),
});

/**
 * run-alerts: thresholds + due deadlines computed by the scheduler from
 * Settings and the alert rules (DropAlertRule / DeadlineWindowRule).
 */
export const runAlertsPayloadSchema = z.object({
  requestedAt: z.string().datetime(),
  dropAlert: z.object({
    defaultPct: z.number().min(0).max(100),
    overrides: z.record(z.string(), z.number().min(0).max(100)),
  }),
  deadlineWarningHours: z.number().int().min(0),
  dueDeadlines: z.array(
    z.object({ id: z.string(), title: z.string(), dueAt: z.string().datetime() }),
  ),
});

/** execute-approved-action: enqueued only by POST /actions/:id/approve. */
export const executeApprovedActionPayloadSchema = z.object({
  actionId: z.string().uuid(),
});

/** Cron tick payload (scheduler-internal). */
export const tickPayloadSchema = z.object({}).passthrough();

export type RunBriefPayload = z.infer<typeof runBriefPayloadSchema>;
export type RunAlertsPayload = z.infer<typeof runAlertsPayloadSchema>;
export type ExecuteApprovedActionPayload = z.infer<typeof executeApprovedActionPayloadSchema>;
