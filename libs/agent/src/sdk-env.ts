/**
 * The ONLY secrets/paths the Claude Code subprocess receives (plus SDK_LIMITS). The SDK replaces
 * (does not merge) the child env when `env` is set, so nothing else from this
 * process — Gmail tokens, the Google client secret, DATABASE_URL — leaks into
 * the agent loop. ANTHROPIC_API_KEY is never passed: auth is OAuth only.
 */
export const SDK_ENV_KEYS = ['CLAUDE_CODE_OAUTH_TOKEN', 'PATH', 'HOME'] as const;

/**
 * Non-secret limits passed with the env (docs: "Cap subagent depth,
 * concurrency, and spend"). Depth 1 = the researcher can't spawn subagents.
 */
export const SDK_LIMITS = {
  CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH: '1',
  CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS: '3',
} as const;

export function buildSdkEnv(source: NodeJS.ProcessEnv): Record<string, string> {
  if (!source.CLAUDE_CODE_OAUTH_TOKEN) {
    throw new Error('CLAUDE_CODE_OAUTH_TOKEN is required for agent runs');
  }
  const env: Record<string, string> = { ...SDK_LIMITS };
  for (const key of SDK_ENV_KEYS) {
    const value = source[key];
    if (value) env[key] = value;
  }
  return env;
}
