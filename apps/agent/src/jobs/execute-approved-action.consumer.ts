import { Inject, Injectable } from '@nestjs/common';
import { AgentOptions, checkInit, loadSdk, PromptLoader } from '@agent/agent';
import { ACTION_REPOSITORY, JOB_RUN_REPOSITORY } from '@agent/core';
import type { ActionRepository, JobRunRepository } from '@agent/core';
import {
  executeApprovedActionPayloadSchema,
  sendEmailPayloadSchema,
  type ExecuteApprovedActionPayload,
} from '@agent/contracts';
import { JOB_NAMES } from '@agent/queue';
import { RecordedJob } from './recorded-job';

/**
 * execute-approved-action -> query() (execute-action: send_email only).
 * The sendGuard hook allows the call only if it matches the APPROVED row
 * exactly; the status hooks mark the row SENT/FAILED. A failed send fails the
 * job (never retried: retryLimit 0), so it is visible in job runs and reaches
 * the job-failed dead letter.
 */
@Injectable()
export class ExecuteApprovedActionConsumer extends RecordedJob<ExecuteApprovedActionPayload> {
  readonly name = JOB_NAMES.EXECUTE_APPROVED_ACTION;
  protected readonly schema = executeApprovedActionPayloadSchema;
  private readonly prompts = new PromptLoader();

  constructor(
    private readonly agentOptions: AgentOptions,
    @Inject(ACTION_REPOSITORY) private readonly actions: ActionRepository,
    @Inject(JOB_RUN_REPOSITORY) jobRuns: JobRunRepository,
  ) {
    super(jobRuns);
  }

  protected async process({ actionId }: ExecuteApprovedActionPayload): Promise<void> {
    const action = await this.actions.findById(actionId);
    if (!action || action.status !== 'APPROVED') {
      this.logger.warn(`skip ${actionId}: ${action ? action.status : 'not found'}`);
      return;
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

    // The hooks set SENT/FAILED. If no valid send happened, fail closed.
    const after = await this.actions.findById(actionId);
    if (after?.status === 'APPROVED') {
      const error = failure ?? 'agent did not send the approved email';
      await this.actions.updateStatus(actionId, 'FAILED', { error });
      throw new Error(`approved email ${actionId} not sent: ${error}`);
    }
    if (after?.status === 'FAILED') {
      throw new Error(`approved email ${actionId} failed: ${after.error ?? 'unknown error'}`);
    }
  }
}
