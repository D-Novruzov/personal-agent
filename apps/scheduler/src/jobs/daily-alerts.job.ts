import { Inject, Injectable } from '@nestjs/common';
import {
  DEADLINE_REPOSITORY,
  DEFAULT_DEADLINE_WARNING_HOURS,
  DEFAULT_DROP_ALERT_PCT,
  DeadlineWindowRule,
  JOB_QUEUE,
  JOB_RUN_REPOSITORY,
  SETTINGS_REPOSITORY,
  ScheduledJob,
  WATCHLIST_REPOSITORY,
} from '@agent/core';
import type {
  DeadlineRepository,
  JobQueue,
  JobRunRepository,
  SettingsRepository,
  WatchlistRepository,
} from '@agent/core';
import { runAlertsPayloadSchema, type RunAlertsPayload } from '@agent/contracts';
import { JOB_NAMES } from '@agent/queue';
import { schedulerEnv } from '../config/env';

const num = async (settings: SettingsRepository, key: string, fallback: number) => {
  const v = (await settings.get(key))?.value;
  return typeof v === 'number' ? v : fallback;
};

/**
 * Once-a-day tick -> enqueue run-alerts with the alert-rule inputs:
 * - drop alert: default -5% (Settings.alertDropPctDefault) + per-ticker overrides
 * - deadlines inside the warning window (Settings.deadlineWarningHours, default 48h)
 */
@Injectable()
export class DailyAlertsJob extends ScheduledJob<RunAlertsPayload> {
  readonly name = JOB_NAMES.DAILY_ALERTS_TICK;
  // DAILY_ALERTS_CRON, default 21:00 every day, in SCHEDULER_TZ (default Asia/Tbilisi).
  readonly cron = schedulerEnv().DAILY_ALERTS_CRON;
  readonly target = JOB_NAMES.RUN_ALERTS;

  constructor(
    @Inject(JOB_QUEUE) queue: JobQueue,
    @Inject(JOB_RUN_REPOSITORY) runs: JobRunRepository,
    @Inject(SETTINGS_REPOSITORY) private readonly settings: SettingsRepository,
    @Inject(WATCHLIST_REPOSITORY) private readonly watchlist: WatchlistRepository,
    @Inject(DEADLINE_REPOSITORY) private readonly deadlines: DeadlineRepository,
  ) {
    super(queue, runs);
  }

  protected async payload(): Promise<RunAlertsPayload> {
    const [defaultPct, warningHours, items, open] = await Promise.all([
      num(this.settings, 'alertDropPctDefault', DEFAULT_DROP_ALERT_PCT),
      num(this.settings, 'deadlineWarningHours', DEFAULT_DEADLINE_WARNING_HOURS),
      this.watchlist.list(),
      this.deadlines.listOpen(),
    ]);
    const inWindow = new DeadlineWindowRule(warningHours);

    return runAlertsPayloadSchema.parse({
      requestedAt: new Date().toISOString(),
      dropAlert: {
        defaultPct,
        overrides: Object.fromEntries(
          items.filter((i) => i.dropAlertPct !== null).map((i) => [i.ticker, i.dropAlertPct]),
        ),
      },
      deadlineWarningHours: warningHours,
      dueDeadlines: open
        .filter((d) => inWindow.isSatisfiedBy(d))
        .map((d) => ({ id: d.id, title: d.title, dueAt: d.dueAt.toISOString() })),
    });
  }
}
