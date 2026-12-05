import { Injectable } from '@nestjs/common';
import type { Account, MailMessage, MailMessageSummary, MailReader } from '@agent/core';

/**
 * Gmail READ adapter. Bound to the MAIL_READER port in api and worker.
 * Uses the GMAIL_*_READ_REFRESH_TOKEN credentials — never SEND tokens.
 *
 * Stub for M1: wiring only, implementation lands in a later milestone.
 */
@Injectable()
export class GmailReader implements MailReader {
  async search(_account: Account, _query: string, _max?: number): Promise<MailMessageSummary[]> {
    throw new Error('TODO: implement Gmail search via googleapis with READ refresh tokens');
  }

  async get(_account: Account, _id: string): Promise<MailMessage> {
    throw new Error('TODO: implement Gmail message fetch via googleapis with READ refresh tokens');
  }
}
