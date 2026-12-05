import type { Account } from './accounts';

export interface MailMessageSummary {
  id: string;
  threadId: string;
  from: string;
  subject: string;
  date: Date;
}

export interface MailMessage extends MailMessageSummary {
  to: string[];
  snippet: string;
  body: string;
}

export interface OutboundEmail {
  to: string[];
  subject: string;
  body: string;
  cc?: string[];
  bcc?: string[];
  inReplyTo?: string;
}

/**
 * READ side of Gmail. Implemented by the Gmail reader adapter and injected
 * into api/worker. Never grants send capability.
 */
export interface MailReader {
  search(account: Account, query: string, max?: number): Promise<MailMessageSummary[]>;
  get(account: Account, id: string): Promise<MailMessage>;
}

/**
 * SEND side of Gmail. Implemented only by the Gmail sender adapter and
 * injected only into the sender service.
 */
export interface MailSender {
  send(account: Account, message: OutboundEmail): Promise<{ id: string }>;
}
