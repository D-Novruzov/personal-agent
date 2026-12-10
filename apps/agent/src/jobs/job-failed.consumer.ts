import { Inject, Injectable } from '@nestjs/common';
import { replyLanguageSetting, scheduledLanguage } from '@agent/agent';
import { alertKey, JOB_RUN_REPOSITORY, SETTINGS_REPOSITORY } from '@agent/core';
import type { JobMeta, JobRunRepository, SettingsRepository } from '@agent/core';
import {
  executeApprovedActionPayloadSchema,
  runAlertsPayloadSchema,
  runBriefPayloadSchema,
} from '@agent/contracts';
import { z } from 'zod';
import { JOB_NAMES } from '@agent/queue';
import { JobNotifier } from './job-notifier';
import { failureNotification, jobLabel, type JobLabel } from './notification-text';
import { RecordedJob, type RunRecord } from './recorded-job';

/**
 * Which job failed. pg-boss copies only the failed job's data (and its error
 * as `output`) into the dead letter, so the queue is recognised by its payload.
 * Alerts first: a run-alerts payload also satisfies the (smaller) run-brief schema.
 */
export function describeFailedJob(data: unknown): { queue: string; job: JobLabel; label: string } {
  const manual = (data as { trigger?: string } | null)?.trigger === 'manual';
  const found = (queue: string, job: JobLabel) => ({ queue, job, label: jobLabel(job, 'en') });
  if (runAlertsPayloadSchema.safeParse(data).success) {
    return found(JOB_NAMES.RUN_ALERTS, manual ? 'manualAlerts' : 'alerts');
  }
  if (runBriefPayloadSchema.safeParse(data).success) {
    return found(JOB_NAMES.RUN_BRIEF, manual ? 'manualBrief' : 'brief');
  }
  if (executeApprovedActionPayloadSchema.safeParse(data).success) {
    return found(JOB_NAMES.EXECUTE_APPROVED_ACTION, 'action');
  }
  return found('unknown', 'other');
}

/** The failure reason from pg-boss's serialized error (`output`), one short line. */
export function failureReason(output: unknown): string {
  const o = output as { message?: unknown; value?: { message?: unknown } } | null | undefined;
  const message = o?.message ?? o?.value?.message;
  const text =
    typeof message === 'string' ? message : output ? JSON.stringify(output) : 'unknown error';
  const line = text.split('\n')[0] ?? text;
  return line.length > 200 ? `${line.slice(0, 199)}…` : line;
}

/**
 * job-failed: the dead letter of run-brief, run-alerts and
 * execute-approved-action (after their last attempt). Pushes "<job> failed"
 * with the reason, once per queue per local day (AlertSent job-failed:<queue>).
 * run-brief and run-alerts already push that on their last attempt with the
 * same key, so this one only reaches the user when they could not (e.g. the
 * agent process was killed mid-run and pg-boss expired the job).
 */
@Injectable()
export class JobFailedConsumer extends RecordedJob<unknown> {
  readonly name = JOB_NAMES.JOB_FAILED;
  protected readonly schema = z.unknown();

  constructor(
    private readonly notifier: JobNotifier,
    @Inject(SETTINGS_REPOSITORY) private readonly settings: SettingsRepository,
    @Inject(JOB_RUN_REPOSITORY) jobRuns: JobRunRepository,
  ) {
    super(jobRuns);
  }

  protected async process(data: unknown, meta: JobMeta | undefined, run: RunRecord): Promise<void> {
    const { queue, job } = describeFailedJob(data);
    const reason = failureReason(meta?.output);
    this.logger.warn(`${queue} failed for good: ${reason}`);
    const lang = scheduledLanguage(await replyLanguageSetting(this.settings));
    run.outcome = await this.notifier.once(
      alertKey('job-failed', queue),
      failureNotification(job, reason, lang),
    );
  }
}
