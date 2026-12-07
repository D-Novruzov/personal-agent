import { Global, Module } from '@nestjs/common';
import { GOOGLE_TOKENS, MAIL_READER, MAIL_SENDER, MARKET_DATA } from '@agent/core';
import type { GoogleTokens } from '@agent/core';
import { GmailRestMailReader } from '@agent/gmail/reader';
import { GmailRestMailSender } from '@agent/gmail/sender';
import { GoogleTokenService, googleOAuthConfigFromEnv } from '@agent/gmail/tokens';
import { FinnhubMarketData } from '@agent/market';

/**
 * Ports -> adapters. The only place concrete external adapters are chosen.
 * Env has already been validated by ConfigModule (fail fast) when these run.
 */
@Global()
@Module({
  providers: [
    {
      provide: GOOGLE_TOKENS,
      useFactory: () => new GoogleTokenService(googleOAuthConfigFromEnv(process.env)),
    },
    {
      provide: MAIL_READER,
      inject: [GOOGLE_TOKENS],
      useFactory: (tokens: GoogleTokens) =>
        new GmailRestMailReader(tokens, {
          bodyMaxChars: Number(process.env.GMAIL_BODY_MAX_CHARS) || undefined,
        }),
    },
    { provide: MAIL_SENDER, useClass: GmailRestMailSender },
    {
      provide: MARKET_DATA,
      useFactory: () => new FinnhubMarketData(process.env.FINNHUB_API_KEY ?? ''),
    },
  ],
  exports: [GOOGLE_TOKENS, MAIL_READER, MAIL_SENDER, MARKET_DATA],
})
export class AdaptersModule {}
