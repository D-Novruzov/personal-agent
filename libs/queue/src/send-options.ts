import type { EnqueueOptions } from '@agent/core';
import { JOB_NAMES, type JobName } from './job-names';

/**
 * Every send() option shape the apps use. Keep them here so the startup
 * self-check (self-check.ts) validates exactly what production sends.
 * pg-boss singleton slots are aligned to the Unix epoch, not to local days:
 * daily keys carry the local date so a new local day is always a new key.
 */

/** One-day slot for once-a-day keys ("brief:2026-12-08"). Must not exceed the archive interval. */
export const DAILY_SLOT_SECONDS = 86_400;
/** A double tap on a "run now" button within two minutes queues one run. */
export const MANUAL_SLOT_SECONDS = 120;
/** execute-approved-action: one job per action per hour slot. */
export const EXECUTE_SINGLETON_SECONDS = 3600;

export const dailyJobOptions = (key: string): EnqueueOptions => ({
  singletonKey: key,
  singletonSeconds: DAILY_SLOT_SECONDS,
});

/** "Brief me now" / "Run alerts now". */
export const MANUAL_BRIEF_SINGLETON: EnqueueOptions = {
  singletonKey: 'brief:manual',
  singletonSeconds: MANUAL_SLOT_SECONDS,
};
export const MANUAL_ALERTS_SINGLETON: EnqueueOptions = {
  singletonKey: 'alerts:manual',
  singletonSeconds: MANUAL_SLOT_SECONDS,
};

/**
 * Idempotency for execute-approved-action. A duplicate is harmless anyway: the
 * consumer skips anything not APPROVED and the sendGuard claim allows one send.
 */
export const executeJobKey = (actionId: string) => `action:${actionId}`;
export const executeJobOptions = (actionId: string): EnqueueOptions => ({
  singletonKey: executeJobKey(actionId),
  singletonSeconds: EXECUTE_SINGLETON_SECONDS,
});

/** A failed tick's push: once per tick per local day. */
export const notifyFailureOptions = (job: string, localDate: string): EnqueueOptions =>
  dailyJobOptions(`notify-failure:${job}:${localDate}`);

/** One sample of every (queue, send options) combination in use, for the self-check. */
export const SEND_OPTION_SAMPLES: ReadonlyArray<{ queue: JobName; options: EnqueueOptions }> = [
  { queue: JOB_NAMES.RUN_BRIEF, options: dailyJobOptions('brief:2026-01-01') },
  { queue: JOB_NAMES.RUN_ALERTS, options: dailyJobOptions('alerts:2026-01-01') },
  { queue: JOB_NAMES.RUN_BRIEF, options: MANUAL_BRIEF_SINGLETON },
  { queue: JOB_NAMES.RUN_ALERTS, options: MANUAL_ALERTS_SINGLETON },
  {
    queue: JOB_NAMES.EXECUTE_APPROVED_ACTION,
    options: executeJobOptions('00000000-0000-4000-8000-000000000000'),
  },
  { queue: JOB_NAMES.NOTIFY_FAILURE, options: notifyFailureOptions('morning-brief', '2026-01-01') },
  // Cron ticks are sent by pg-boss's timekeeper with no options.
  { queue: JOB_NAMES.MORNING_BRIEF_TICK, options: {} },
  { queue: JOB_NAMES.DAILY_ALERTS_TICK, options: {} },
];
