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

/** The Gmail message id from send_email's result (`gmailMessageId` in its structured output). */
export function gmailMessageId(toolResponse: unknown): string | null {
  const text = typeof toolResponse === 'string' ? toolResponse : JSON.stringify(toolResponse ?? '');
  // The JSON may be nested in a text block, so quotes can arrive escaped.
  const m = /gmailMessageId\\*"\s*:\s*\\*"([A-Za-z0-9_-]+)/.exec(text);
  return m ? m[1]! : null;
}

/**
 * PostToolUse / PostToolUseFailure hook on send_email (execute-action only):
 * records the outcome on the action row the sendGuard claimed.
 *
 * Verified with pnpm smoke: an MCP tool that returns `isError: true` fires
 * PostToolUseFailure (with the error text in `error`), never PostToolUse.
 * So PostToolUse = SENT (with the Gmail message id) and PostToolUseFailure = FAILED.
 * Only a SENDING row is moved, so a replay can never flip a final state. If
 * neither fires, the row stays SENDING and the consumer marks it UNKNOWN.
 */
export function actionStatusHook(ctx: ActionStatusContext): HookCallback {
  return async (input, _toolUseID, _opts): Promise<HookJSONOutput> => {
    if (ctx.mode !== 'execute-action' || !ctx.actionId) return {};
    const event = input as {
      hook_event_name: string;
      tool_name?: string;
      tool_response?: unknown;
      error?: unknown;
    };
    if (event.tool_name !== MCP.SEND_EMAIL) return {};

    const action = await ctx.actions.findById(ctx.actionId);
    if (!action || action.status !== 'SENDING') return {};

    if (event.hook_event_name === 'PostToolUseFailure') {
      const error = typeof event.error === 'string' && event.error ? event.error : 'send failed';
      await ctx.actions.updateStatus(ctx.actionId, 'FAILED', { error: truncate(error, 500) });
    } else if (event.hook_event_name === 'PostToolUse') {
      await ctx.actions.updateStatus(ctx.actionId, 'SENT', {
        error: null,
        sentMessageId: gmailMessageId(event.tool_response),
      });
    }
    return {};
  };
}
