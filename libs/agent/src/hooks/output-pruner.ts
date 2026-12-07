import type { HookCallback, HookJSONOutput, PostToolUseHookInput } from '../sdk';
import { LIMITS, truncate } from '../text';
import { MCP_TOOL_PREFIX } from '../tool-names';

/** Hook matcher: every tool on our MCP server. */
export const OUTPUT_PRUNER_MATCHER = `^${MCP_TOOL_PREFIX}`;

/**
 * Returns a pruned tool response, or undefined when it already fits.
 * For our MCP tools the SDK passes `tool_response` as a STRING (the text the
 * model will see; verified with pnpm smoke), and a string updatedToolOutput
 * replaces it. Anything else is serialised and cut, as a safety net.
 */
export function pruneToolResponse(
  response: unknown,
  max: number = LIMITS.prunedToolResult,
): string | undefined {
  const text = typeof response === 'string' ? response : JSON.stringify(response ?? null);
  return text.length > max ? truncate(text, max) : undefined;
}

/**
 * PostToolUse hook (context management): oversized results from our tools are
 * cut down via hookSpecificOutput.updatedToolOutput before Claude sees them.
 */
export function outputPrunerHook(max: number = LIMITS.prunedToolResult): HookCallback {
  return async (input, _toolUseID, _opts): Promise<HookJSONOutput> => {
    const post = input as PostToolUseHookInput;
    if (post.hook_event_name !== 'PostToolUse') return {};
    const pruned = pruneToolResponse(post.tool_response, max);
    if (pruned === undefined) return {};
    return { hookSpecificOutput: { hookEventName: 'PostToolUse', updatedToolOutput: pruned } };
  };
}
