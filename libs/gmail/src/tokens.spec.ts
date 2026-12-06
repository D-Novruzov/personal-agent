import { describe, expect, it } from 'vitest';
import { isReauthRequired } from '@agent/core';
import { GoogleTokenService, type GoogleOAuthConfig } from './tokens';

const config: GoogleOAuthConfig = {
  clientId: 'cid',
  clientSecret: 'csecret',
  refreshTokens: {
    PERSONAL: { read: 'pr', send: 'ps' },
    UNIVERSITY: { read: 'ur', send: 'us' },
  },
};

const okFetch = (calls: string[]) =>
  (async (_url: unknown, init?: RequestInit) => {
    calls.push(new URLSearchParams(String(init?.body)).get('refresh_token') ?? '');
    return new Response(JSON.stringify({ access_token: `at-${calls.length}`, expires_in: 3600 }));
  }) as typeof fetch;

describe('GoogleTokenService', () => {
  it('single-flights concurrent refreshes and caches the result', async () => {
    const calls: string[] = [];
    const svc = new GoogleTokenService(config, okFetch(calls));
    const [a, b] = await Promise.all([
      svc.getAccessToken('PERSONAL', 'read'),
      svc.getAccessToken('PERSONAL', 'read'),
    ]);
    expect(a).toBe('at-1');
    expect(b).toBe('at-1');
    await svc.getAccessToken('PERSONAL', 'read');
    expect(calls).toEqual(['pr']);
  });

  it('uses the separate send refresh token for purpose=send', async () => {
    const calls: string[] = [];
    const svc = new GoogleTokenService(config, okFetch(calls));
    await svc.getAccessToken('UNIVERSITY', 'send');
    expect(calls).toEqual(['us']);
  });

  it('maps invalid_grant to ReauthRequiredError', async () => {
    const fetchFn = (async () =>
      new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 })) as typeof fetch;
    const svc = new GoogleTokenService(config, fetchFn);
    const err = await svc.getAccessToken('PERSONAL', 'read').catch((e: unknown) => e);
    expect(isReauthRequired(err)).toBe(true);
  });
});
