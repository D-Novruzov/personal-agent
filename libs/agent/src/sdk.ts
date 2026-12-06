// The Claude Agent SDK is ESM-only; this package is CommonJS. Types come in via
// a resolution-mode import, the runtime via a cached dynamic import().
export type {
  AgentDefinition,
  HookCallback,
  HookCallbackMatcher,
  HookEvent,
  HookInput,
  HookJSONOutput,
  Options as SdkOptions,
  PostToolUseHookInput,
  PreToolUseHookInput,
  SDKMessage,
  SDKMessage as SdkMessage,
  SDKResultMessage as SdkResultMessage,
  McpSdkServerConfigWithInstance,
} from '@anthropic-ai/claude-agent-sdk' with { 'resolution-mode': 'import' };

export type AgentSdk = typeof import('@anthropic-ai/claude-agent-sdk', {
  with: { 'resolution-mode': 'import' },
});

let sdk: Promise<AgentSdk> | undefined;

export function loadSdk(): Promise<AgentSdk> {
  sdk ??= import('@anthropic-ai/claude-agent-sdk');
  return sdk;
}
