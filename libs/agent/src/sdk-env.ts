/**
 * The ONLY environment the Claude Code subprocess receives. The SDK replaces
 * (does not merge) the child env when `env` is set, so nothing else from this
 * process — Gmail tokens, the Google client secret, DATABASE_URL — leaks into
 * the agent loop. ANTHROPIC_API_KEY is never passed: auth is OAuth only.
 */
export const SDK_ENV_KEYS = ['CLAUDE_CODE_OAUTH_TOKEN', 'PATH', 'HOME'] as const;

export function buildSdkEnv(source: NodeJS.ProcessEnv): Record<string, string> {
  if (!source.CLAUDE_CODE_OAUTH_TOKEN) {
    throw new Error('CLAUDE_CODE_OAUTH_TOKEN is required for agent runs');
  }
  const env: Record<string, string> = {};
  for (const key of SDK_ENV_KEYS) {
    const value = source[key];
    if (value) env[key] = value;
  }
  return env;
}
