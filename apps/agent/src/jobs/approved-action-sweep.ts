import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ACTION_REPOSITORY } from '@agent/core';
import type { ActionRepository, EnqueueOptions } from '@agent/core';
import { JOB_NAMES } from '@agent/queue';
import { executeJobKey, executeJobOptions } from '../actions/execute-job';

/** What the sweep needs from the queue (PgBossQueue in the app, a fake in tests). */
export interface SweepQueue {
  hasLiveJob(name: string, singletonKey: string): Promise<boolean>;
  enqueue<T>(name: string, payload: T, options?: EnqueueOptions): Promise<string | null>;
}

/** Settles a SENDING action whose job is gone (ExecuteApprovedActionConsumer.settle). */
export type SettleSend = (actionId: string, failure?: string) => Promise<unknown>;

export const SWEEP_INTERVAL_MS = 60 * 60 * 1000;

/**
 * On agent startup and hourly:
 *   - APPROVED with no live execute job (the enqueue was lost, or the agent
 *     stopped before the run claimed it) -> enqueue it again. Nothing was sent:
 *     only the sendGuard's claim moves it on.
 *   - SENDING with no live job (the agent stopped mid-send) -> settled as
 *     UNKNOWN, and the user is told to check the Sent folder. Never re-sent.
 */
@Injectable()
export class ApprovedActionSweep implements OnModuleDestroy {
  private readonly logger = new Logger(ApprovedActionSweep.name);
  private timer?: NodeJS.Timeout;

  constructor(@Inject(ACTION_REPOSITORY) private readonly actions: ActionRepository) {}

  start(queue: SweepQueue, settle: SettleSend): void {
    const run = () =>
      this.sweep(queue, settle).catch((err: unknown) =>
        this.logger.error(`sweep failed: ${err instanceof Error ? err.message : String(err)}`),
      );
    void run();
    this.timer = setInterval(run, SWEEP_INTERVAL_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async sweep(
    queue: SweepQueue,
    settle: SettleSend,
  ): Promise<{ requeued: string[]; unknown: string[] }> {
    const name = JOB_NAMES.EXECUTE_APPROVED_ACTION;
    const requeued: string[] = [];
    for (const action of await this.actions.listByStatus('APPROVED')) {
      if (await queue.hasLiveJob(name, executeJobKey(action.id))) continue;
      const jobId = await queue.enqueue(name, { actionId: action.id }, executeJobOptions(action.id));
      if (jobId) requeued.push(action.id);
    }
    const unknown: string[] = [];
    for (const action of await this.actions.listByStatus('SENDING')) {
      if (await queue.hasLiveJob(name, executeJobKey(action.id))) continue;
      await settle(action.id, 'the agent stopped during the send');
      unknown.push(action.id);
    }
    if (requeued.length || unknown.length) {
      this.logger.warn(`re-enqueued ${requeued.length} approved, ${unknown.length} send(s) UNKNOWN`);
    }
    return { requeued, unknown };
  }
}
