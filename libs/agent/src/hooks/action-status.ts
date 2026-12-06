import type { ActionRepository } from '@agent/core';
import type { RunMode } from '../modes';
import type { HookCallback, HookJSONOutput } from '../sdk';
import { truncate } from '../text';
import { unqualify } from '../tool-registry';
import { SEND_EMAIL } from './send-guard';

export interface ActionStatusContext {
  mode: RunMode;
  actionId?: string;
  actions: Pick<ActionRepository, 'findById' | 'updateStatus'>;
}

/** True when a tool response is an MCP error result. */
export function isErrorResponse(response: unknown): boolean {
  return (
    typeof response === 'object' &&
    response !== null &&
    (response as { isError?: unknown }).isError === true
  );
}

function errorText(response: unknown, fallback: string): string {
  const content = (response as { content?: Array<{ text?: string }> } | null)?.content;
  const text = Array.isArray(content) ? content.map((c) => c.text ?? '').join(' ') : '';
  return truncate(text || fallback, 500);
}

/**
 * PostToolUse / PostToolUseFailure hook on send_email (execute-action only):
 * records the outcome on the action row — SENT on success, FAILED otherwise.
 * Only an APPROVED row is moved, so a replay can never flip a final state.
 */
export function actionStatusHook(ctx: ActionStatusContext): HookCallback {
  return async (input): Promise<HookJSONOutput> => {
    if (ctx.mode !== 'execute-action' || !ctx.actionId) return {};
    const event = input as {
      hook_event_name: string;
      tool_name?: string;
      tool_response?: unknown;
      error?: string;
    };
    if (!event.tool_name || unqualify(event.tool_name) !== SEND_EMAIL) return {};

    const action = await ctx.actions.findById(ctx.actionId);
    if (!action || action.status !== 'APPROVED') return {};

    const failed =
      event.hook_event_name === 'PostToolUseFailure' || isErrorResponse(event.tool_response);
    if (failed) {
      await ctx.actions.updateStatus(ctx.actionId, 'FAILED', {
        error: errorText(event.tool_response, event.error ?? 'send failed'),
      });
    } else {
      await ctx.actions.updateStatus(ctx.actionId, 'SENT', { error: null });
    }
    return {};
  };
}
