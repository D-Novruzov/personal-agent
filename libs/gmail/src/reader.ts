import { Inject, Injectable } from '@nestjs/common';
import { GOOGLE_TOKENS } from '@agent/core';
import type {
  AccountKind,
  GoogleTokens,
  MailMessage,
  MailMessageSummary,
  MailReader,
} from '@agent/core';

/**
 * MAIL_READER adapter over the Gmail REST API, using READ-scope access tokens
 * from GOOGLE_TOKENS.
 */
@Injectable()
export class GmailRestMailReader implements MailReader {
  constructor(@Inject(GOOGLE_TOKENS) private readonly tokens: GoogleTokens) {}

  async search(account: AccountKind, _query: string, _max = 10): Promise<MailMessageSummary[]> {
    await this.tokens.getAccessToken(account, 'read');
    // TODO: GET https://gmail.googleapis.com/gmail/v1/users/me/messages?q=...
    //       then messages.get(format=metadata) per id.
    throw new Error('TODO: GmailRestMailReader.search not implemented');
  }

  async get(account: AccountKind, _id: string): Promise<MailMessage> {
    await this.tokens.getAccessToken(account, 'read');
    // TODO: GET .../messages/{id}?format=full, decode the text/plain part.
    throw new Error('TODO: GmailRestMailReader.get not implemented');
  }
}
