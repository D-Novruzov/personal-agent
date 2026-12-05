import { z } from 'zod';

// Action payload schemas. The sender validates the payload before executing an
// approved action — defence in depth on top of the DB status check.

export const sendEmailPayloadSchema = z.object({
  to: z.array(z.string().email()).min(1),
  subject: z.string().min(1),
  body: z.string(),
  cc: z.array(z.string().email()).optional(),
  bcc: z.array(z.string().email()).optional(),
  inReplyTo: z.string().optional(),
});

export type SendEmailPayload = z.infer<typeof sendEmailPayloadSchema>;

/** Payload schema keyed by action type. */
export const actionPayloadSchemas = {
  SEND_EMAIL: sendEmailPayloadSchema,
} as const;
