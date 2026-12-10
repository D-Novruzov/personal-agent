import { Inject, Injectable } from '@nestjs/common';
import { alertKey, JOB_RUN_REPOSITORY } from '@agent/core';
import type { JobRunRepository } from '@agent/core';
import { notifyFailurePayloadSchema, type NotifyFailurePayload } from '@agent/contracts';
import { JOB_NAMES } from '@agent/queue';
import { JobNotifier } from './job-notifier';
import { RecordedJob, type RunRecord } from './recorded-job';

/** Human names of the scheduler's ticks. */
const TICK_LABELS: Record<string, string> = {
  [JOB_NAMES.MORNING_BRIEF_TICK]: 'morning brief',
  [JOB_NAMES.DAILY_ALERTS_TICK]: 'daily alerts',
};

/**
 * notify-failure: a scheduler tick failed after its last retry (the scheduler
 * has no push keys). Sends "Scheduled <job> failed" with the reason, once per
 * tick per local day (AlertSent key job-failed:<tick>).
 */
@Injectable()
export class NotifyFailureConsumer extends RecordedJob<NotifyFailurePayload> {
  readonly name = JOB_NAMES.NOTIFY_FAILURE;
  protected readonly schema = notifyFailurePayloadSchema;

  constructor(
    private readonly notifier: JobNotifier,
    @Inject(JOB_RUN_REPOSITORY) jobRuns: JobRunRepository,
  ) {
    super(jobRuns);
  }

  protected async process(p: NotifyFailurePayload, _meta: unknown, run: RunRecord): Promise<void> {
    const label = TICK_LABELS[p.job] ?? p.job;
    run.outcome = await this.notifier.once(alertKey('job-failed', p.job), {
      title: `Scheduled ${label} failed`,
      body: p.reason,
      screen: 'dashboard',
    });
  }
}
