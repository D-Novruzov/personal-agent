import type { AccountKind } from './accounts';

export interface MailMessageSummary {
  id: string;
  threadId: string;
  from: string;
  subject: string;
  date: Date;
  snippet: string;
}

export interface MailMessage extends MailMessageSummary {
  to: string[];
  cc: string[];
  /** Plain-text body. Tool handlers trim this before it reaches the model. */
  body: string;
}

export interface OutboundEmail {
  to: string[];
  cc?: string[];
  subject: string;
  /** Plain text. */
  body: string;
  /** Gmail thread to reply into, if any. */
  replyThreadId?: string;
}

/** READ side of Gmail. Never grants send capability. */
export interface MailReader {
  search(account: AccountKind, query: string, max?: number): Promise<MailMessageSummary[]>;
  get(account: AccountKind, id: string): Promise<MailMessage>;
}

/**
 * SEND side of Gmail. Only ever invoked from the `send_email` tool in
 * `execute-action` mode, after the sendGuard hook has matched the call
 * against an APPROVED action row.
 */
export interface MailSender {
  /** False when no send grant is configured for the account. */
  canSend(account: AccountKind): boolean;
  send(account: AccountKind, message: OutboundEmail): Promise<{ id: string }>;
}
