import { Global, Module } from '@nestjs/common';
import {
  GOOGLE_TOKENS,
  MAIL_READER,
  MAIL_SENDER,
  MARKET_DATA,
  NOTIFIER,
  PUSH_SUBSCRIPTION_REPOSITORY,
} from '@agent/core';
import type { GoogleTokens, PushSubscriptionRepository } from '@agent/core';
import { DEFAULT_VAPID_SUBJECT } from '@agent/contracts';
import { GmailRestMailReader } from '@agent/gmail/reader';
import { GmailRestMailSender } from '@agent/gmail/sender';
import { GoogleTokenService, googleOAuthConfigFromEnv } from '@agent/gmail/tokens';
import { FinnhubMarketData } from '@agent/market';
import webpush from 'web-push';
import { WebPushNotifier } from '../push/web-push.notifier';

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
    {
      provide: MAIL_SENDER,
      inject: [GOOGLE_TOKENS],
      useFactory: (tokens: GoogleTokens) => new GmailRestMailSender(tokens),
    },
    {
      provide: MARKET_DATA,
      useFactory: () => new FinnhubMarketData(process.env.FINNHUB_API_KEY ?? ''),
    },
    {
      provide: NOTIFIER,
      inject: [PUSH_SUBSCRIPTION_REPOSITORY],
      useFactory: (subscriptions: PushSubscriptionRepository) =>
        new WebPushNotifier(
          subscriptions,
          {
            publicKey: process.env.VAPID_PUBLIC_KEY ?? '',
            privateKey: process.env.VAPID_PRIVATE_KEY ?? '',
            subject: process.env.VAPID_SUBJECT || DEFAULT_VAPID_SUBJECT,
          },
          (subscription, payload, options) =>
            webpush.sendNotification(subscription, payload, options),
        ),
    },
  ],
  exports: [GOOGLE_TOKENS, MAIL_READER, MAIL_SENDER, MARKET_DATA, NOTIFIER],
})
export class AdaptersModule {}
