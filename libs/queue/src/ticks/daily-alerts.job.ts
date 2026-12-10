import { Inject, Injectable } from '@nestjs/common';
import {
  DEADLINE_REPOSITORY,
  DEFAULT_DEADLINE_WARNING_HOURS,
  DEFAULT_DROP_ALERT_PCT,
  DeadlineWindowRule,
  JOB_QUEUE,
  JOB_RUN_REPOSITORY,
  localDate,
  OverdueDeadlineRule,
  SETTINGS_REPOSITORY,
  ScheduledJob,
  WATCHLIST_REPOSITORY,
} from '@agent/core';
import type {
  Deadline,
  DeadlineRepository,
  EnqueueOptions,
  JobQueue,
  JobRunRepository,
  SettingsRepository,
  WatchlistRepository,
} from '@agent/core';
import { runAlertsPayloadSchema, type RunAlertsPayload } from '@agent/contracts';
import { JOB_NAMES } from '../job-names';
import { dailyJobOptions } from '../send-options';
import { TICK_CONFIG, type TickConfig } from './tick-config';

const num = async (settings: SettingsRepository, key: string, fallback: number) => {
  const v = (await settings.get(key))?.value;
  return typeof v === 'number' ? v : fallback;
};

const ref = (d: Deadline) => ({ id: d.id, title: d.title, dueAt: d.dueAt.toISOString() });

/**
 * Once-a-day tick -> enqueue run-alerts with the alert-rule inputs:
 * - drop alert: default -5% (Settings.alertDropPctDefault) + per-ticker overrides
 *   (the agent's consumer applies them to fresh quotes)
 * - deadlines inside the warning window (DeadlineWindowRule, Settings.deadlineWarningHours, default 48h)
 * - overdue deadlines: still OPEN, past due by up to 7 days (OverdueDeadlineRule)
 */
@Injectable()
export class DailyAlertsJob extends ScheduledJob<RunAlertsPayload> {
  readonly name = JOB_NAMES.DAILY_ALERTS_TICK;
  // DAILY_ALERTS_CRON, default 21:00 every day, in APP_TZ (default Asia/Tbilisi).
  readonly cron: string;
  readonly target = JOB_NAMES.RUN_ALERTS;

  constructor(
    @Inject(JOB_QUEUE) queue: JobQueue,
    @Inject(JOB_RUN_REPOSITORY) runs: JobRunRepository,
    @Inject(SETTINGS_REPOSITORY) private readonly settings: SettingsRepository,
    @Inject(WATCHLIST_REPOSITORY) private readonly watchlist: WatchlistRepository,
    @Inject(DEADLINE_REPOSITORY) private readonly deadlines: DeadlineRepository,
    @Inject(TICK_CONFIG) private readonly config: TickConfig,
  ) {
    super(queue, runs);
    this.cron = config.DAILY_ALERTS_CRON;
  }

  protected payload(now: Date): Promise<RunAlertsPayload> {
    return this.alertsPayload(now);
  }

  /** The run-alerts payload as of `now` (also used by "Run alerts now"). */
  async alertsPayload(now: Date): Promise<RunAlertsPayload> {
    const [defaultPct, warningHours, items, open] = await Promise.all([
      num(this.settings, 'alertDropPctDefault', DEFAULT_DROP_ALERT_PCT),
      num(this.settings, 'deadlineWarningHours', DEFAULT_DEADLINE_WARNING_HOURS),
      this.watchlist.list(),
      this.deadlines.listOpen(),
    ]);
    const inWindow = new DeadlineWindowRule(warningHours, () => now);
    const overdue = new OverdueDeadlineRule(undefined, () => now);

    return runAlertsPayloadSchema.parse({
      requestedAt: now.toISOString(),
      dropAlert: {
        defaultPct,
        overrides: Object.fromEntries(
          items.filter((i) => i.dropAlertPct !== null).map((i) => [i.ticker, i.dropAlertPct]),
        ),
      },
      deadlineWarningHours: warningHours,
      dueDeadlines: open.filter((d) => inWindow.isSatisfiedBy(d)).map(ref),
      overdueDeadlines: open.filter((d) => overdue.isSatisfiedBy(d)).map(ref),
    });
  }

  /** One alert run per local day. */
  protected override enqueueOptions(now: Date): EnqueueOptions {
    return dailyJobOptions(`alerts:${localDate(now, this.config.APP_TZ)}`);
  }

  protected override dailyTimeZone(): string {
    return this.config.APP_TZ;
  }
}
