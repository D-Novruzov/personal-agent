import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ACTION_REPOSITORY, JOB_QUEUE } from '@agent/core';
import type { Action as DomainAction, ActionRepository, ActionStatus, JobQueue } from '@agent/core';
import {
  createActionRequestSchema,
  emailActionPayloadSchema,
  executeApprovedActionPayloadSchema,
  type Action,
  type CreateActionRequest,
} from '@agent/contracts';
import { JOB_NAMES } from '@agent/queue';
import { executeJobOptions } from './execute-job';

const toDto = (a: DomainAction): Action => ({
  id: a.id,
  type: a.type,
  account: a.account,
  payload: emailActionPayloadSchema.parse(a.payload),
  status: a.status,
  createdAt: a.createdAt.toISOString(),
  error: a.error,
  sentMessageId: a.sentMessageId,
});

/**
 * Human-in-the-loop approvals. The ONLY way an action becomes APPROVED is an
 * explicit POST /actions/:id/approve — the agent can never approve anything.
 */
@Injectable()
export class ActionsService {
  constructor(
    @Inject(ACTION_REPOSITORY) private readonly actions: ActionRepository,
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
  ) {}

  async list(status: ActionStatus): Promise<Action[]> {
    return (await this.actions.listByStatus(status)).map(toDto);
  }

  async get(id: string): Promise<Action> {
    const action = await this.actions.findById(id);
    if (!action) throw new NotFoundException(`action ${id} not found`);
    return toDto(action);
  }

  /**
   * Edit a PENDING draft (to, cc, subject, body). Approval then fixes exactly
   * this content: the sendGuard compares the send against the row as approved.
   */
  async updateDraft(id: string, payload: unknown): Promise<Action> {
    const updated = await this.actions.updatePendingPayload(
      id,
      emailActionPayloadSchema.parse(payload),
    );
    if (!updated) throw await this.notPending(id);
    return toDto(updated);
  }

  async createDraft(input: CreateActionRequest): Promise<Action> {
    const parsed = createActionRequestSchema.parse(input);
    return toDto(
      await this.actions.create({
        type: 'SEND_EMAIL',
        account: parsed.account,
        payload: emailActionPayloadSchema.parse(parsed.payload),
      }),
    );
  }

  /**
   * PENDING -> APPROVED (atomic), then enqueue one execute-approved-action job
   * (singletonKey action:<id>). If the enqueue is lost, the startup/hourly
   * sweep re-enqueues APPROVED actions that have no live job.
   */
  async approve(id: string): Promise<void> {
    const approved = await this.actions.transition(id, 'PENDING', 'APPROVED');
    if (!approved) throw await this.notPending(id);
    const payload = executeApprovedActionPayloadSchema.parse({ actionId: approved.id });
    await this.queue.enqueue(
      JOB_NAMES.EXECUTE_APPROVED_ACTION,
      payload,
      executeJobOptions(approved.id),
    );
  }

  async reject(id: string): Promise<void> {
    const rejected = await this.actions.transition(id, 'PENDING', 'REJECTED');
    if (!rejected) throw await this.notPending(id);
  }

  private async notPending(id: string): Promise<Error> {
    const existing = await this.actions.findById(id);
    return existing
      ? new ConflictException(`action ${id} is ${existing.status}, not PENDING`)
      : new NotFoundException(`action ${id} not found`);
  }
}
