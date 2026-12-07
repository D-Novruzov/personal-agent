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
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;

/** Query string of GET /api/actions. */
export const listActionsQuerySchema = z.object({
  status: actionStatusSchema.default('PENDING'),
});
