import { z } from 'zod';
import { actionStatusSchema } from './web';

// Server-only HTTP DTOs (the browser-facing contract lives in ./web).

const capabilities = z.object({ read: z.boolean(), send: z.boolean() });

/** GET /api/health. Lists which accounts can read/send — names only, never values. */
export const healthResponseSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  db: z.enum(['up', 'down']),
  accounts: z
    .object({ PERSONAL: capabilities, UNIVERSITY: capabilities })
    .optional(),
  push: z.object({ configured: z.boolean(), subscriptions: z.number().int() }).optional(),
  /**
   * Startup self-check: would pg-boss accept every queue policy and send
   * option? `agent` is this process; `scheduler` is the scheduler's last
   * recorded check ("unknown" before it ran). Any failure makes status "degraded".
   */
  queue: z
    .object({
      agent: z.object({ ok: z.boolean(), problems: z.array(z.string()) }),
      scheduler: z.object({
        status: z.enum(['ok', 'failed', 'unknown']),
        error: z.string().nullable(),
        checkedAt: z.string().datetime().nullable(),
      }),
    })
    .optional(),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;

/** Query string of GET /api/actions. */
export const listActionsQuerySchema = z.object({
  status: actionStatusSchema.default('PENDING'),
});

/** POST /api/admin/run-tick/:job: what the tick did (localhost only). */
export const runTickResponseSchema = z.object({
  job: z.string(),
  target: z.string(),
  status: z.enum(['enqueued', 'deduplicated', 'skipped', 'failed']),
  jobId: z.string().nullable(),
  reason: z.string().optional(),
  error: z.string().optional(),
});
export type RunTickResponse = z.infer<typeof runTickResponseSchema>;
