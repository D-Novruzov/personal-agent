import { sendEmailArgsShape } from '@agent/contracts';
import type { AccountKind } from '@agent/core';
import { verifyClaimedSend } from '../hooks/send-guard';
import { TOOL } from '../tool-names';
import type { ToolDefinition } from '../tool-registry';
import { attempt, data, fail, ok, type ToolResult } from '../tool-result';
import { withReauth, type ToolDeps } from './deps';

/**
 * gated: send_email(account, to, cc, subject, body, replyThreadId).
 *
 * - chat:           creates a PENDING action and returns "awaiting approval".
 *                   Approval happens only via POST /actions/:id/approve.
 * - execute-action: sends. The PreToolUse sendGuard already matched every
 *                   argument against the APPROVED row and claimed it
 *                   (SENDING); the handler re-checks both.
 * - scheduled:      disallowed; refuses if ever reached.
 *
 * An account without a send grant fails in both modes: no undeliverable draft.
 */
export function gatedTools(deps: ToolDeps): ToolDefinition<any>[] {
  const notConfigured = (account: AccountKind): ToolResult =>
    fail('auth', `${account.toLowerCase()} sending not configured`, {
      retryable: false,
      next: `Do not retry. Tell the user sending from the ${account.toLowerCase()} account is not set up (no Gmail send grant), so nothing was drafted or sent.`,
    });

  const sendEmail: ToolDefinition<typeof sendEmailArgsShape> = {
    name: TOOL.SEND_EMAIL,
    autonomy: 'gated',
    description: [
      'Draft an email for the user to approve. It appears under Pending drafts on the Dashboard and in Approvals; nothing is sent until the user taps Approve and confirms.',
      'Use it when the user asks you to write, reply to or send an email.',
      'Do NOT use it to look up emails, and do NOT tell the user it was sent — it is only a draft.',
      'Input: account to send from, recipients, optional cc, subject, plain-text body, replyThreadId when replying.',
      "Returns the action id of the draft, waiting for the user's approval.",
    ].join('\n'),
    inputShape: sendEmailArgsShape,
    handler: (args, ctx) =>
      attempt(async () => {
        const { account, ...payload } = args;
        if (!deps.sender.canSend(account)) return notConfigured(account);

        if (ctx.mode === 'chat') {
          const action = await deps.actions.create({ type: 'SEND_EMAIL', account, payload });
          return ok(
            `Draft saved as action ${action.id}. It is waiting for approval (under Pending drafts on the Dashboard and in Approvals); nothing has been sent.`,
          );
        }

        const check = await verifyClaimedSend({ ...ctx, actions: deps.actions }, args);
        if (!check.ok) {
          return fail('validation', `send refused: ${check.reason}`, {
            retryable: false,
            next: 'Stop. Do not retry with different arguments; report that the send was refused.',
          });
        }
        const sent = await withReauth(deps, () => deps.sender.send(account, payload));
        return data({ status: 'sent', gmailMessageId: sent.id, message: 'Sent.' });
      }),
  };
  return [sendEmail];
}
