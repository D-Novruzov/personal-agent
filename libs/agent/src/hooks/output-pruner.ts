import type { HookCallback, HookJSONOutput, PostToolUseHookInput } from '../sdk';
import { LIMITS, truncate } from '../text';
import { MCP_TOOL_PREFIX } from '../tool-names';

/** Hook matcher: every tool on our MCP server. */
export const OUTPUT_PRUNER_MATCHER = `^${MCP_TOOL_PREFIX}`;

type TextBlock = { type: 'text'; text: string };

const isTextBlock = (b: unknown): b is TextBlock =>
  typeof b === 'object' &&
  b !== null &&
  (b as TextBlock).type === 'text' &&
  typeof (b as TextBlock).text === 'string';

/** Shrinks every text block so the total stays within `max` chars. */
function pruneBlocks(blocks: unknown[], max: number): unknown[] | undefined {
  const texts = blocks.filter(isTextBlock);
  const total = texts.reduce((n, b) => n + b.text.length, 0);
  if (total <= max) return undefined;
  const perBlock = Math.max(200, Math.floor(max / Math.max(1, texts.length)));
  return blocks.map((b) => (isTextBlock(b) ? { ...b, text: truncate(b.text, perBlock) } : b));
}

/**
 * Returns a pruned copy of a tool response, or undefined when it already fits.
 * Handles the shapes tools produce: plain strings, MCP results
 * ({ content, structuredContent? }), bare content-block arrays, other JSON.
 * Oversized structuredContent is dropped in favour of a truncated text copy.
 */
export function pruneToolResponse(
  response: unknown,
  max: number = LIMITS.prunedToolResult,
): unknown {
  if (typeof response === 'string') {
    return response.length > max ? truncate(response, max) : undefined;
  }
  if (Array.isArray(response)) return pruneBlocks(response, max);
  if (typeof response === 'object' && response !== null) {
    const r = response as { content?: unknown; structuredContent?: unknown };
    if (r.structuredContent !== undefined) {
      const json = JSON.stringify(r.structuredContent);
      if (json.length <= max) return undefined;
      const { structuredContent: _drop, ...rest } = r;
      return { ...rest, content: [{ type: 'text', text: truncate(json, max) }] };
    }
    if (Array.isArray(r.content)) {
      const pruned = pruneBlocks(r.content, max);
      return pruned ? { ...r, content: pruned } : undefined;
    }
    const json = JSON.stringify(response);
    return json.length > max ? truncate(json, max) : undefined;
  }
  return undefined;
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
