import type { ActionRepository } from '@agent/core';
import type { RunMode } from '../modes';
import type { HookCallback, HookJSONOutput } from '../sdk';
import { truncate } from '../text';
import { MCP } from '../tool-names';

export interface ActionStatusContext {
  mode: RunMode;
  actionId?: string;
  actions: Pick<ActionRepository, 'findById' | 'updateStatus'>;
}

/**
 * PostToolUse / PostToolUseFailure hook on send_email (execute-action only):
 * records the outcome on the action row.
 *
 * Verified with pnpm smoke: an MCP tool that returns `isError: true` fires
 * PostToolUseFailure (with the error text in `error`), never PostToolUse.
 * So PostToolUse = SENT and PostToolUseFailure = FAILED.
 * Only an APPROVED row is moved, so a replay can never flip a final state.
 */
export function actionStatusHook(ctx: ActionStatusContext): HookCallback {
  return async (input, _toolUseID, _opts): Promise<HookJSONOutput> => {
    if (ctx.mode !== 'execute-action' || !ctx.actionId) return {};
    const event = input as { hook_event_name: string; tool_name?: string; error?: unknown };
    if (event.tool_name !== MCP.SEND_EMAIL) return {};

    const action = await ctx.actions.findById(ctx.actionId);
    if (!action || action.status !== 'APPROVED') return {};

    if (event.hook_event_name === 'PostToolUseFailure') {
      const error = typeof event.error === 'string' && event.error ? event.error : 'send failed';
      await ctx.actions.updateStatus(ctx.actionId, 'FAILED', { error: truncate(error, 500) });
    } else if (event.hook_event_name === 'PostToolUse') {
      await ctx.actions.updateStatus(ctx.actionId, 'SENT', { error: null });
    }
    return {};
  };
}
