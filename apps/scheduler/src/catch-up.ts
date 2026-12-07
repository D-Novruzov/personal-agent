import { localDate, startOfLocalDay } from '@agent/core';
import { previousRun } from '@agent/queue';

export type CatchUpDecision =
  | { run: true; missed: Date }
  | { run: false; reason: 'not-due-yet' | 'already-ran'; missed?: Date };

/**
 * Catch-up after downtime: if today's scheduled time (in `tz`) has passed and
 * the job has no SUCCEEDED run since local midnight, it should run once now.
 * A job whose time has not come yet today is left to its cron.
 */
export async function catchUpDecision(
  job: { name: string; cron: string },
  tz: string,
  now: Date,
  succeededSince: (jobName: string, since: Date) => Promise<boolean>,
): Promise<CatchUpDecision> {
  const missed = previousRun(job.cron, tz, now);
  if (localDate(missed, tz) !== localDate(now, tz)) return { run: false, reason: 'not-due-yet' };
  if (await succeededSince(job.name, startOfLocalDay(now, tz))) {
    return { run: false, reason: 'already-ran', missed };
  }
  return { run: true, missed };
}

/** Schedules stored in pg-boss that no registered ScheduledJob owns (renamed or removed jobs). */
export function staleSchedules(stored: readonly string[], registered: readonly string[]): string[] {
  const known = new Set(registered);
  return stored.filter((name) => !known.has(name));
}
