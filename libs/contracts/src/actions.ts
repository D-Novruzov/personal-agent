import { z } from 'zod';
import { accountSchema, emailActionPayloadSchema } from './web';

// The payload stored on a SEND_EMAIL action row is exactly the web contract's
// email payload (to, cc?, subject, body, replyThreadId?). The account lives
// on the action row itself.
export const sendEmailPayloadSchema = emailActionPayloadSchema;
export type SendEmailPayload = z.infer<typeof sendEmailPayloadSchema>;

/**
 * Input shape of the gated `send_email` tool:
 * send_email(account, to, cc, subject, body, replyThreadId).
 * Kept as a raw shape so the agent's tool registry can hand it to the SDK.
 */
export const sendEmailArgsShape = {
  account: accountSchema.describe('Account to send from: PERSONAL or UNIVERSITY'),
  to: z.array(z.string().email()).min(1).describe('Recipient addresses'),
  cc: z.array(z.string().email()).optional().describe('CC addresses'),
  subject: z.string().min(1).describe('Subject line'),
  body: z.string().min(1).describe('Plain-text body'),
  replyThreadId: z.string().optional().describe('Gmail thread id when replying in a thread'),
};
export const sendEmailArgsSchema = z.object(sendEmailArgsShape);
export type SendEmailArgs = z.infer<typeof sendEmailArgsSchema>;

/** Payload schema keyed by action type. */
export const actionPayloadSchemas = {
  SEND_EMAIL: sendEmailPayloadSchema,
} as const;
