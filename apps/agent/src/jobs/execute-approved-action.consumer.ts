import { Inject, Injectable } from '@nestjs/common';
import {
  AgentOptions,
  checkInit,
  invokeTool,
  loadSdk,
  PromptLoader,
  TOOL,
  TOOL_REGISTRY,
  type ToolRegistry,
} from '@agent/agent';
import { ACTION_REPOSITORY, JOB_RUN_REPOSITORY, MAIL_SENDER } from '@agent/core';
import type { Action, ActionRepository, JobRunRepository, MailSender } from '@agent/core';
import {
  executeApprovedActionPayloadSchema,
  sendEmailPayloadSchema,
  type ExecuteApprovedActionPayload,
} from '@agent/contracts';
import { JOB_NAMES } from '@agent/queue';
import { RecordedJob, type HandledFailure } from './recorded-job';

/** Short, body-free description of an email for notifications and logs. */
function describeEmail(action: Action): string {
  const payload = sendEmailPayloadSchema.safeParse(action.payload);
  if (!payload.success) return `action ${action.id}`;
  const subject =
    payload.data.subject.length > 60 ? `${payload.data.subject.slice(0, 59)}…` : payload.data.subject;
  return `"${subject}" to ${payload.data.to.join(', ')}`;
}

/**
 * execute-approved-action -> query() (execute-action: send_email only).
 *
 * The sendGuard hook allows the call only if it matches the APPROVED row
 * exactly and claims it (APPROVED -> SENDING); the status hooks then mark it
 * SENT (with the Gmail id) or FAILED. After the run this consumer settles
 * whatever is left:
 *   - still APPROVED -> FAILED "agent did not send" (nothing was sent)
 *   - still SENDING  -> UNKNOWN: it may have been sent; the user is told to
 *                       check the Sent folder
 * A send is never retried automatically (retryLimit 0, and failures are
 * handled here rather than thrown into the dead letter).
 */
@Injectable()
export class ExecuteApprovedActionConsumer extends RecordedJob<ExecuteApprovedActionPayload> {
  readonly name = JOB_NAMES.EXECUTE_APPROVED_ACTION;
  protected readonly schema = executeApprovedActionPayloadSchema;
  private readonly prompts = new PromptLoader();

  constructor(
    private readonly agentOptions: AgentOptions,
    @Inject(ACTION_REPOSITORY) private readonly actions: ActionRepository,
    @Inject(MAIL_SENDER) private readonly sender: MailSender,
    @Inject(TOOL_REGISTRY) private readonly registry: ToolRegistry,
    @Inject(JOB_RUN_REPOSITORY) jobRuns: JobRunRepository,
  ) {
    super(jobRuns);
  }

  protected async process({
    actionId,
  }: ExecuteApprovedActionPayload): Promise<void | HandledFailure> {
    const action = await this.actions.findById(actionId);
    if (!action || action.status !== 'APPROVED') {
      this.logger.warn(`skip ${actionId}: ${action ? action.status : 'not found'}`);
      return;
    }
    if (!this.sender.canSend(action.account)) {
      const error = `${action.account.toLowerCase()} sending not configured`;
      await this.actions.updateStatus(actionId, 'FAILED', { error });
      return this.settle(actionId);
    }

    const args = { account: action.account, ...sendEmailPayloadSchema.parse(action.payload) };
    let failure: string | undefined;
    try {
      const { query } = await loadSdk();
      const options = await this.agentOptions.build('execute-action', { actionId });
      const prompt = this.prompts.render('execute-action.task.md', {
        actionId,
        args: JSON.stringify(args, null, 2),
      });
      for await (const message of query({ prompt, options })) {
        checkInit(message, options);
        if (message.type === 'result' && (message.subtype !== 'success' || message.is_error)) {
          failure = `run failed: ${message.subtype}`;
        }
      }
    } catch (err) {
      // query() also throws after an error result; keep the more specific reason.
      failure ??= err instanceof Error ? err.message : String(err);
    }
    return this.settle(actionId, failure);
  }

  /**
   * Final state after a run (also used by the sweep for a SENDING row whose
   * job is gone). Notifies the user of anything but SENT.
   */
  async settle(actionId: string, failure?: string): Promise<void | HandledFailure> {
    const after = await this.actions.findById(actionId);
    if (!after) return { failed: `action ${actionId} disappeared` };
    const email = describeEmail(after);

    switch (after.status) {
      case 'SENT':
        this.logger.log(`sent ${actionId} (Gmail ${after.sentMessageId ?? 'id unknown'})`);
        return;
      case 'APPROVED': {
        const error = `agent did not send${failure ? `: ${failure}` : ''}`;
        await this.actions.updateStatus(actionId, 'FAILED', { error: error.slice(0, 500) });
        await this.notify(actionId, 'Email not sent', `${email} was not sent: ${error}`);
        return { failed: `approved email ${actionId} not sent: ${error}` };
      }
      case 'SENDING': {
        const error = `send outcome unknown${failure ? ` (${failure})` : ''}: check your Sent folder`;
        await this.actions.updateStatus(actionId, 'UNKNOWN', { error: error.slice(0, 500) });
        await this.notify(
          actionId,
          'Email may not have been sent',
          `${email}: the send started but its result was not recorded. Check your Sent folder before sending it again.`,
        );
        return { failed: `approved email ${actionId}: ${error}` };
      }
      case 'FAILED': {
        const error = after.error ?? 'unknown error';
        await this.notify(actionId, 'Email failed', `${email} failed: ${error}`);
        return { failed: `approved email ${actionId} failed: ${error}` };
      }
      default:
        return { failed: `approved email ${actionId} ended as ${after.status}` };
    }
  }

  private async notify(actionId: string, title: string, body: string): Promise<void> {
    const result = await invokeTool(
      this.registry.get(TOOL.NOTIFY_USER)!,
      {
        title,
        body: body.length > 500 ? `${body.slice(0, 499)}…` : body,
        about: [{ kind: 'other', subject: `send:${actionId}` }],
      },
      { mode: 'scheduled' },
    );
    this.logger.warn(`${title} (${actionId}): ${result.content[0]?.text ?? ''}`);
  }
}
