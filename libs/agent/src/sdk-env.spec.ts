import { describe, expect, it } from 'vitest';
import { buildSdkEnv } from './sdk-env';

describe('buildSdkEnv', () => {
  it('passes only CLAUDE_CODE_OAUTH_TOKEN, PATH, HOME and the subagent limits', () => {
    const env = buildSdkEnv({
      CLAUDE_CODE_OAUTH_TOKEN: 'oauth',
      PATH: '/usr/bin',
      HOME: '/home/node',
      ANTHROPIC_API_KEY: 'must-not-leak',
      GMAIL_PERSONAL_SEND_REFRESH_TOKEN: 'must-not-leak',
      DATABASE_URL: 'must-not-leak',
    });
    expect(Object.keys(env).sort()).toEqual([
      'CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS',
      'CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH',
      'CLAUDE_CODE_OAUTH_TOKEN',
      'HOME',
      'PATH',
    ]);
    expect(env.CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH).toBe('1');
  });

  it('refuses to run without the OAuth token', () => {
    expect(() => buildSdkEnv({ PATH: '/usr/bin' })).toThrowError(/CLAUDE_CODE_OAUTH_TOKEN/);
  });
});
