import { z } from 'zod';

// Server-only HTTP DTOs (the browser-facing contract lives in ./web).

export const healthResponseSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  db: z.enum(['up', 'down']),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;

/** Query string of GET /api/actions. */
export const listActionsQuerySchema = z.object({
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'SENT', 'FAILED']).default('PENDING'),
});
