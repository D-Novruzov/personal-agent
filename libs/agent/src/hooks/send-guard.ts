import type { Action, ActionRepository } from '@agent/core';
import { sendEmailArgsSchema, sendEmailPayloadSchema } from '@agent/contracts';
import type { RunMode } from '../modes';
import type { HookCallback, HookJSONOutput, PreToolUseHookInput } from '../sdk';
import { qualify, unqualify } from '../tool-registry';

export const SEND_EMAIL = 'send_email';

export interface SendGuardContext {
  mode: RunMode;
  /** The action this execute-action run was started for. */
  actionId?: string;
  actions: Pick<ActionRepository, 'findById'>;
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
 * equals an absent one (cc: undefined ≡ cc: []), nothing else is normalised —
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

/** Pure decision logic behind the PreToolUse sendGuard hook. */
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
 * PreToolUse hook. Denies any send_email call the decision rejects; otherwise
 * expresses no opinion so normal permissions (allowedTools) still apply.
 */
export function sendGuardHook(ctx: SendGuardContext): HookCallback {
  return async (input): Promise<HookJSONOutput> => {
    const pre = input as PreToolUseHookInput;
    if (pre.hook_event_name !== 'PreToolUse' || unqualify(pre.tool_name) !== SEND_EMAIL) return {};
    const decision = await evaluateSendGuard(ctx, pre.tool_input);
    if (decision.kind !== 'deny') return {};
    return {
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: `sendGuard: ${decision.reason}`,
      },
    };
  };
}

export const SEND_EMAIL_MATCHER = qualify(SEND_EMAIL);
