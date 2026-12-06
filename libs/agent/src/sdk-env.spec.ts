import { describe, expect, it } from 'vitest';
import { buildSdkEnv } from './sdk-env';

describe('buildSdkEnv', () => {
  it('passes only CLAUDE_CODE_OAUTH_TOKEN, PATH and HOME', () => {
    const env = buildSdkEnv({
      CLAUDE_CODE_OAUTH_TOKEN: 'oauth',
      PATH: '/usr/bin',
      HOME: '/home/node',
      ANTHROPIC_API_KEY: 'must-not-leak',
      GMAIL_PERSONAL_SEND_REFRESH_TOKEN: 'must-not-leak',
      DATABASE_URL: 'must-not-leak',
    });
    expect(Object.keys(env).sort()).toEqual(['CLAUDE_CODE_OAUTH_TOKEN', 'HOME', 'PATH']);
  });

  it('refuses to run without the OAuth token', () => {
    expect(() => buildSdkEnv({ PATH: '/usr/bin' })).toThrowError(/CLAUDE_CODE_OAUTH_TOKEN/);
  });
});
