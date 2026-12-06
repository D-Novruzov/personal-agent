import { sendEmailArgsShape } from '@agent/contracts';
import { evaluateSendGuard, SEND_EMAIL } from '../hooks/send-guard';
import type { ToolDefinition } from '../tool-registry';
import { withReauth, type ToolDeps } from './deps';

/**
 * gated: send_email(account, to, cc, subject, body, replyThreadId).
 *
 * - chat:           creates a PENDING action and returns "awaiting approval".
 *                   Nothing is sent. Approval happens only via
 *                   POST /actions/:id/approve — never inferred from chat.
 * - execute-action: actually sends. The PreToolUse sendGuard has already
 *                   matched every argument against the APPROVED row; the
 *                   handler re-checks (defence in depth).
 * - scheduled:      not in the profile at all; refuses if reached anyway.
 */
export function gatedTools(deps: ToolDeps): ToolDefinition<any>[] {
  const sendEmail: ToolDefinition<typeof sendEmailArgsShape> = {
    name: SEND_EMAIL,
    description:
      'Send an email. In chat this only DRAFTS it: an approval request is created and the user must approve it in the app before anything is sent. Use plain-text bodies. Pass replyThreadId to reply in a thread.',
    autonomy: 'gated',
    inputShape: sendEmailArgsShape,
    handler: async (args, ctx) => {
      const { account, ...payload } = args;

      if (ctx.mode === 'chat') {
        const action = await deps.actions.create({ type: 'SEND_EMAIL', account, payload });
        return `Draft saved as action ${action.id}. Awaiting the user's approval in the app — nothing has been sent.`;
      }

      const decision = await evaluateSendGuard({ ...ctx, actions: deps.actions }, args);
      if (decision.kind !== 'allow-send') {
        throw new Error(
          `send refused: ${decision.kind === 'deny' ? decision.reason : 'not an execute-action run'}`,
        );
      }
      const sent = await withReauth(deps, () => deps.sender.send(account, payload));
      return `Sent (Gmail message ${sent.id}).`;
    },
  };
  return [sendEmail];
}
