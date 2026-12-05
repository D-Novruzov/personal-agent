import { z } from 'zod';

// Job payload schemas. api validates before enqueueing; worker validates on
// receipt. Job *names* live in libs/queue (JOB_NAMES constants).

export const pingPayloadSchema = z.object({
  message: z.string().default('ping'),
  at: z.string().datetime().optional(),
});

export const heartbeatPayloadSchema = z.object({
  at: z.string().datetime(),
});

export type PingPayload = z.infer<typeof pingPayloadSchema>;
export type HeartbeatPayload = z.infer<typeof heartbeatPayloadSchema>;
