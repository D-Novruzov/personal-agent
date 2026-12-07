import { Injectable, Logger } from '@nestjs/common';
import { ReauthRequiredError } from '@agent/core';
import type { AccountKind, GoogleTokens, TokenPurpose } from '@agent/core';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
/** Refresh a little before Google's stated expiry. */
const EXPIRY_SKEW_MS = 60_000;

export interface GoogleOAuthConfig {
  clientId: string;
  clientSecret: string;
  /** Refresh token per account + purpose. Read and send are separate grants. */
  refreshTokens: Record<AccountKind, Record<TokenPurpose, string>>;
}

type FetchFn = typeof fetch;

interface CachedToken {
  accessToken: string;
  expiresAt: number;
}

/**
 * GOOGLE_TOKENS adapter.
 *
 * - Access tokens live in memory only (never persisted, never logged).
 * - Single-flight: concurrent callers for the same account+purpose share one
 *   in-flight refresh request.
 * - `invalid_grant` -> {@link ReauthRequiredError}; tool handlers turn that
 *   into a notify_user "please re-authorise" message.
 */
@Injectable()
export class GoogleTokenService implements GoogleTokens {
  private readonly logger = new Logger(GoogleTokenService.name);
  private readonly cache = new Map<string, CachedToken>();
  private readonly inFlight = new Map<string, Promise<string>>();

  constructor(
    private readonly config: GoogleOAuthConfig,
    private readonly fetchFn: FetchFn = fetch,
    private readonly now: () => number = Date.now,
  ) {}

  isConfigured(account: AccountKind, purpose: TokenPurpose): boolean {
    return Boolean(this.config.refreshTokens[account][purpose]);
  }

  async getAccessToken(account: AccountKind, purpose: TokenPurpose): Promise<string> {
    if (!this.isConfigured(account, purpose)) {
      throw new Error(`no Google ${purpose} grant configured for ${account}`);
    }
    const key = `${account}:${purpose}`;
    const cached = this.cache.get(key);
    if (cached && cached.expiresAt - EXPIRY_SKEW_MS > this.now()) return cached.accessToken;

    const pending = this.inFlight.get(key);
    if (pending) return pending;

    const refresh = this.refresh(account, purpose, key).finally(() => this.inFlight.delete(key));
    this.inFlight.set(key, refresh);
    return refresh;
  }

  private async refresh(account: AccountKind, purpose: TokenPurpose, key: string): Promise<string> {
    const body = new URLSearchParams({
      client_id: this.config.clientId,
      client_secret: this.config.clientSecret,
      refresh_token: this.config.refreshTokens[account][purpose],
      grant_type: 'refresh_token',
    });
    const res = await this.fetchFn(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body,
    });
    const json = (await res.json().catch(() => ({}))) as {
      access_token?: string;
      expires_in?: number;
      error?: string;
    };

    if (!res.ok || !json.access_token) {
      this.cache.delete(key);
      if (json.error === 'invalid_grant') throw new ReauthRequiredError(account, purpose);
      // Only the status and Google's error code — never the request body.
      this.logger.warn(`token refresh failed for ${key}: ${res.status} ${json.error ?? ''}`);
      throw new Error(`Google token refresh failed (${res.status})`);
    }

    const token = {
      accessToken: json.access_token,
      expiresAt: this.now() + (json.expires_in ?? 3600) * 1000,
    };
    this.cache.set(key, token);
    return token.accessToken;
  }
}

/** Builds the config from the (already zod-validated) agent environment. */
export function googleOAuthConfigFromEnv(env: NodeJS.ProcessEnv): GoogleOAuthConfig {
  const get = (name: string) => env[name] ?? '';
  return {
    clientId: get('GOOGLE_CLIENT_ID'),
    clientSecret: get('GOOGLE_CLIENT_SECRET'),
    refreshTokens: {
      PERSONAL: {
        read: get('GMAIL_PERSONAL_READ_REFRESH_TOKEN'),
        send: get('GMAIL_PERSONAL_SEND_REFRESH_TOKEN'),
      },
      UNIVERSITY: {
        read: get('GMAIL_UNIVERSITY_READ_REFRESH_TOKEN'),
        send: get('GMAIL_UNIVERSITY_SEND_REFRESH_TOKEN'),
      },
    },
  };
}
