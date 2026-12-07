import type { Action, ActionRepository } from '@agent/core';
import { sendEmailArgsSchema, sendEmailPayloadSchema } from '@agent/contracts';
import type { RunMode } from '../modes';
import type { HookCallback, HookJSONOutput, PreToolUseHookInput } from '../sdk';
import { MCP } from '../tool-names';

/** Hook matcher (exact full tool name). */
export const SEND_EMAIL_MATCHER = MCP.SEND_EMAIL;

export interface SendGuardContext {
  mode: RunMode;
  /** The action this execute-action run was started for. */
  actionId?: string;
  actions: Pick<ActionRepository, 'findById' | 'transition'>;
}

export type SendGuardDecision =
  /** execute-action: args match the APPROVED row exactly — the real send may run. */
  | { kind: 'allow-send' }
  /** chat: the handler only creates a PENDING action; nothing is sent. */
  | { kind: 'allow-draft' }
  | { kind: 'deny'; reason: string };

const FIELDS = ['account', 'to', 'cc', 'subject', 'body', 'replyThreadId'] as const;

/**
 * Exact comparison of tool args vs the APPROVED action row. Every field must
 * match; arrays compare element-by-element in order. A missing optional field
 * equals an absent one (cc: undefined ≡ cc: []); nothing else is normalised —
 * no trimming, no case folding.
 */
export function mismatchedFields(action: Action, args: unknown): string[] {
  const parsedArgs = sendEmailArgsSchema.safeParse(args);
  const parsedPayload = sendEmailPayloadSchema.safeParse(action.payload);
  if (!parsedArgs.success) return ['(invalid args)'];
  if (!parsedPayload.success) return ['(invalid action payload)'];

  const a = parsedArgs.data;
  const expected = { account: action.account, ...parsedPayload.data };
  const norm = (field: (typeof FIELDS)[number], v: unknown) =>
    field === 'cc' ? JSON.stringify(v ?? []) : JSON.stringify(v ?? null);

  return FIELDS.filter((f) => norm(f, a[f]) !== norm(f, expected[f]));
}

/** Pure decision logic behind the PreToolUse sendGuard hook (reads, never writes). */
export async function evaluateSendGuard(
  ctx: SendGuardContext,
  args: unknown,
): Promise<SendGuardDecision> {
  switch (ctx.mode) {
    case 'chat':
      return { kind: 'allow-draft' };
    case 'scheduled':
      return { kind: 'deny', reason: 'send_email is never available in scheduled runs' };
    case 'execute-action': {
      if (!ctx.actionId) return { kind: 'deny', reason: 'no approved action bound to this run' };
      const action = await ctx.actions.findById(ctx.actionId);
      if (!action) return { kind: 'deny', reason: `action ${ctx.actionId} not found` };
      if (action.type !== 'SEND_EMAIL') return { kind: 'deny', reason: 'action is not SEND_EMAIL' };
      if (action.status !== 'APPROVED') {
        return { kind: 'deny', reason: `action is ${action.status}, not APPROVED` };
      }
      const diff = mismatchedFields(action, args);
      if (diff.length > 0) {
        return {
          kind: 'deny',
          reason: `arguments differ from the approved action: ${diff.join(', ')}`,
        };
      }
      return { kind: 'allow-send' };
    }
  }
}

/**
 * The handler's own check in execute-action mode: the sendGuard hook must have
 * claimed this action (status SENDING) and the arguments must still match it
 * exactly. Anything else refuses the send.
 */
export async function verifyClaimedSend(
  ctx: Omit<SendGuardContext, 'actions'> & { actions: Pick<ActionRepository, 'findById'> },
  args: unknown,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (ctx.mode !== 'execute-action') return { ok: false, reason: 'not an execute-action run' };
  if (!ctx.actionId) return { ok: false, reason: 'no approved action bound to this run' };
  const action = await ctx.actions.findById(ctx.actionId);
  if (!action) return { ok: false, reason: `action ${ctx.actionId} not found` };
  if (action.status !== 'SENDING') {
    return { ok: false, reason: `action is ${action.status}, not claimed by the sendGuard` };
  }
  const diff = mismatchedFields(action, args);
  if (diff.length > 0) {
    return { ok: false, reason: `arguments differ from the approved action: ${diff.join(', ')}` };
  }
  return { ok: true };
}

/**
 * PreToolUse hook (matcher mcp__agent__send_email, onFailure: 'block').
 *
 * - execute-action + exact match → atomically claims the action
 *   (APPROVED → SENDING), then permissionDecision 'allow'. If the claim loses
 *   (another run got there first), 'deny': one approval, at most one send.
 * - any other execute-action call, any scheduled call → 'deny' + reason
 * - chat → no opinion: the call only drafts, and allowedTools approves it
 *
 * It never swallows errors: if the DB lookup throws, the callback throws and
 * `onFailure: 'block'` blocks the call. A crash can never let a send through.
 */
export function sendGuardHook(ctx: SendGuardContext): HookCallback {
  return async (input, _toolUseID, _opts): Promise<HookJSONOutput> => {
    const pre = input as PreToolUseHookInput;
    if (pre.hook_event_name !== 'PreToolUse' || pre.tool_name !== SEND_EMAIL_MATCHER) return {};

    const decision = await evaluateSendGuard(ctx, pre.tool_input);
    switch (decision.kind) {
      case 'allow-draft':
        return {};
      case 'allow-send': {
        const claimed = await ctx.actions.transition(ctx.actionId!, 'APPROVED', 'SENDING');
        if (!claimed) {
          return {
            hookSpecificOutput: {
              hookEventName: 'PreToolUse',
              permissionDecision: 'deny',
              permissionDecisionReason: 'sendGuard: the action was already claimed by another run',
            },
          };
        }
        return {
          hookSpecificOutput: {
            hookEventName: 'PreToolUse',
            permissionDecision: 'allow',
            permissionDecisionReason:
              'sendGuard: arguments match the APPROVED action exactly; claimed (SENDING)',
          },
        };
      }
      case 'deny':
        return {
          hookSpecificOutput: {
            hookEventName: 'PreToolUse',
            permissionDecision: 'deny',
            permissionDecisionReason: `sendGuard: ${decision.reason}`,
          },
        };
    }
  };
}
