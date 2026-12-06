import { Inject, Injectable, Logger } from '@nestjs/common';
import { AgentRunError, AgentRunner, PromptLoader } from '@agent/agent';
import { ACTION_REPOSITORY } from '@agent/core';
import type { ActionRepository, JobHandler } from '@agent/core';
import {
  executeApprovedActionPayloadSchema,
  sendEmailPayloadSchema,
  type ExecuteApprovedActionPayload,
} from '@agent/contracts';
import { JOB_NAMES } from '@agent/queue';

/**
 * execute-approved-action -> AgentRunner (execute-action: send_email only).
 * The sendGuard hook allows the call only if it matches the APPROVED row
 * exactly; the status hooks mark the row SENT/FAILED.
 */
@Injectable()
export class ExecuteApprovedActionConsumer implements JobHandler<ExecuteApprovedActionPayload> {
  readonly name = JOB_NAMES.EXECUTE_APPROVED_ACTION;
  private readonly logger = new Logger(ExecuteApprovedActionConsumer.name);
  private readonly prompts = new PromptLoader();

  constructor(
    private readonly runner: AgentRunner,
    @Inject(ACTION_REPOSITORY) private readonly actions: ActionRepository,
  ) {}

  async handle(raw: ExecuteApprovedActionPayload): Promise<void> {
    const { actionId } = executeApprovedActionPayloadSchema.parse(raw);
    const action = await this.actions.findById(actionId);
    if (!action || action.status !== 'APPROVED') {
      this.logger.warn(`skip ${actionId}: ${action ? action.status : 'not found'}`);
      return;
    }

    const args = { account: action.account, ...sendEmailPayloadSchema.parse(action.payload) };
    let failure: string | undefined;
    try {
      await this.runner.run({
        mode: 'execute-action',
        actionId,
        prompt: this.prompts.render('execute-action.task.md', {
          actionId,
          args: JSON.stringify(args, null, 2),
        }),
      });
    } catch (err) {
      failure = err instanceof AgentRunError ? `${err.code}: ${err.message}` : String(err);
    }

    // The hooks set SENT/FAILED. If no valid send happened, fail closed.
    const after = await this.actions.findById(actionId);
    if (after?.status === 'APPROVED') {
      await this.actions.updateStatus(actionId, 'FAILED', {
        error: failure ?? 'agent did not send the approved email',
      });
    }
  }
}
