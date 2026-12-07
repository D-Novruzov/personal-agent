import type { AccountKind } from './accounts';

/** Which OAuth grant a token is for. Read and send use separate refresh tokens. */
export type TokenPurpose = 'read' | 'send';

/**
 * Port: hands out short-lived Google access tokens. Implementations keep
 * access tokens in memory only and refresh them on demand.
 */
export interface GoogleTokens {
  getAccessToken(account: AccountKind, purpose: TokenPurpose): Promise<string>;
  /** Whether a refresh token is configured for this account + purpose (never says which value). */
  isConfigured(account: AccountKind, purpose: TokenPurpose): boolean;
}

/**
 * Thrown when Google rejects a refresh token (`invalid_grant`): the user must
 * re-authorise. Callers surface this via the `notify_user` tool.
 */
export class ReauthRequiredError extends Error {
  constructor(
    public readonly account: AccountKind,
    public readonly purpose: TokenPurpose,
  ) {
    super(`Google ${purpose} access for ${account} was revoked or expired — re-authorise.`);
    this.name = 'ReauthRequiredError';
  }
}

/**
 * Structural check — safer than `instanceof` across workspace packages, where
 * more than one copy of this module can be loaded.
 */
export function isReauthRequired(err: unknown): err is ReauthRequiredError {
  return err instanceof Error && err.name === 'ReauthRequiredError';
}
