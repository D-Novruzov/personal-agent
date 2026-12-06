import type { HookCallback, HookJSONOutput, PostToolUseHookInput } from '../sdk';
import { LIMITS, truncate } from '../text';

type TextBlock = { type: 'text'; text: string };

const isTextBlock = (b: unknown): b is TextBlock =>
  typeof b === 'object' &&
  b !== null &&
  (b as TextBlock).type === 'text' &&
  typeof (b as TextBlock).text === 'string';

/** Shrinks every text block so the total stays within `max` chars. */
function pruneBlocks(blocks: unknown[], max: number): unknown[] | undefined {
  const total = blocks.reduce<number>((n, b) => n + (isTextBlock(b) ? b.text.length : 0), 0);
  if (total <= max) return undefined;
  const perBlock = Math.max(200, Math.floor(max / Math.max(1, blocks.filter(isTextBlock).length)));
  return blocks.map((b) => (isTextBlock(b) ? { ...b, text: truncate(b.text, perBlock) } : b));
}

/**
 * Returns a pruned copy of a tool response, or undefined when it already fits.
 * Handles the shapes tools produce: plain strings, MCP results
 * ({ content: [...] }), bare content-block arrays, and arbitrary JSON.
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
    const content = (response as { content?: unknown }).content;
    if (Array.isArray(content)) {
      const pruned = pruneBlocks(content, max);
      return pruned ? { ...(response as object), content: pruned } : undefined;
    }
    const json = JSON.stringify(response);
    return json.length > max ? truncate(json, max) : undefined;
  }
  return undefined;
}

/**
 * PostToolUse hook (context management): any oversized tool result is cut
 * down before it enters the model's context.
 */
export function outputPrunerHook(max: number = LIMITS.prunedToolResult): HookCallback {
  return async (input): Promise<HookJSONOutput> => {
    const post = input as PostToolUseHookInput;
    if (post.hook_event_name !== 'PostToolUse') return {};
    const pruned = pruneToolResponse(post.tool_response, max);
    if (pruned === undefined) return {};
    return { hookSpecificOutput: { hookEventName: 'PostToolUse', updatedToolOutput: pruned } };
  };
}
