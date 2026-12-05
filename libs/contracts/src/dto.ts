import { z } from 'zod';

// HTTP DTOs for the api. Responses are validated/typed through these schemas.

export const healthResponseSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  db: z.enum(['up', 'down']),
});

export const pingResponseSchema = z.object({
  enqueued: z.boolean(),
  jobId: z.string().nullable(),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;
export type PingResponse = z.infer<typeof pingResponseSchema>;
