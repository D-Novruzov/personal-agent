import { Injectable } from '@nestjs/common';
import type { Account, MailSender, OutboundEmail } from '@agent/core';

/**
 * Gmail SEND adapter. Bound to the MAIL_SENDER port ONLY in the sender service.
 * Uses the GMAIL_*_SEND_REFRESH_TOKEN credentials. ESLint forbids importing
 * this module from api/worker.
 *
 * Stub for M1: wiring only, implementation lands in a later milestone.
 */
@Injectable()
export class GmailSender implements MailSender {
  async send(_account: Account, _message: OutboundEmail): Promise<{ id: string }> {
    throw new Error('TODO: implement Gmail send via googleapis with SEND refresh tokens');
  }
}
