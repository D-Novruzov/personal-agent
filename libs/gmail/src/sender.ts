import { Inject, Injectable } from '@nestjs/common';
import { GOOGLE_TOKENS } from '@agent/core';
import type { AccountKind, GoogleTokens, MailSender, OutboundEmail } from '@agent/core';

/**
 * MAIL_SENDER adapter over the Gmail REST API, using SEND-scope access tokens.
 *
 * Only reachable through the `send_email` tool in `execute-action` mode, after
 * the sendGuard hook matched the call to an APPROVED action row.
 * ESLint forbids apps/scheduler from importing this module.
 */
@Injectable()
export class GmailRestMailSender implements MailSender {
  constructor(@Inject(GOOGLE_TOKENS) private readonly tokens: GoogleTokens) {}

  async send(account: AccountKind, _message: OutboundEmail): Promise<{ id: string }> {
    await this.tokens.getAccessToken(account, 'send');
    // TODO: build an RFC 2822 message (threadId when replyThreadId), base64url it
    //       and POST .../users/me/messages/send.
    throw new Error('TODO: GmailRestMailSender.send not implemented');
  }
}
