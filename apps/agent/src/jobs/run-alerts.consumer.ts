import { Inject, Injectable } from '@nestjs/common';
import {
  appTimeZone,
  prefetchMarket,
  replyLanguageSetting,
  scheduledLanguage,
  type Language,
} from '@agent/agent';
import {
  ALERT_SENT_REPOSITORY,
  alertKey,
  JOB_RUN_REPOSITORY,
  localDate,
  MARKET_DATA,
  SETTINGS_REPOSITORY,
  WATCHLIST_REPOSITORY,
} from '@agent/core';
import type {
  AlertSentRepository,
  JobRunRepository,
  MarketData,
  SettingsRepository,
  WatchlistRepository,
} from '@agent/core';
import { runAlertsPayloadSchema } from '@agent/contracts';
import type { z } from 'zod';
import { JOB_NAMES } from '@agent/queue';
import { AlertEnricher, type AlertWording } from './alert-enricher';
import { alertCandidates, type AlertCandidate } from './alert-candidates';
import { JobNotifier } from './job-notifier';
import { alertNotification, failureNotification } from './notification-text';
import { describeRunError, RecordedJob, type RunRecord } from './recorded-job';

type Payload = z.output<typeof runAlertsPayloadSchema>;

/**
 * run-alerts. What must happen is done in code; the agent only writes wording.
 *
 * Every decision is made here: quotes for the watchlist are pre-fetched and
 * DropAlertRule is applied (no drop alerts while markets are closed); due and
 * overdue deadlines come from the scheduler's rules; items already notified
 * today are dropped (AlertSent). Each remaining candidate gets its own push
 * with a deterministic title and body (alertNotification). For drops the
 * agent may first look up the cause (AlertEnricher, time-limited); its text
 * replaces the body when it arrives in time, else the deterministic text is
 * sent. A run that fails for good pushes "Daily alerts failed: <reason>".
 */
@Injectable()
export class RunAlertsConsumer extends RecordedJob<Payload> {
  readonly name = JOB_NAMES.RUN_ALERTS;
  protected readonly schema = runAlertsPayloadSchema;
  private readonly timeZone = appTimeZone(process.env);

  constructor(
    @Inject(WATCHLIST_REPOSITORY) private readonly watchlist: WatchlistRepository,
    @Inject(MARKET_DATA) private readonly market: MarketData,
    @Inject(ALERT_SENT_REPOSITORY) private readonly alertsSent: AlertSentRepository,
    @Inject(SETTINGS_REPOSITORY) private readonly settings: SettingsRepository,
    @Inject(AlertEnricher) private readonly wording: AlertWording,
    private readonly notifier: JobNotifier,
    @Inject(JOB_RUN_REPOSITORY) jobRuns: JobRunRepository,
  ) {
    super(jobRuns);
  }

  /** Time source (tests pin it: market sessions depend on the day). */
  protected now(): Date {
    return new Date();
  }

  protected async process(p: Payload, _meta: unknown, run: RunRecord): Promise<void> {
    const now = this.now();
    // Thresholds as the scheduler computed them at tick time (default + per-ticker overrides).
    const items = (await this.watchlist.list()).map((i) => ({
      ...i,
      dropAlertPct: p.dropAlert.overrides[i.ticker] ?? i.dropAlertPct,
    }));
    const market = await prefetchMarket(this.market, items, p.dropAlert.defaultPct, { now });

    const today = localDate(now, this.timeZone);
    const keys = alertCandidates(market, p).map((c) => c.key);
    const notified = new Set(await this.alertsSent.sentOn(keys, today));
    const candidates = alertCandidates(market, p, notified);
    if (candidates.length === 0) {
      run.outcome = `nothing to notify (${market.marketsOpenToday ? 'markets open' : 'markets closed'}, ${notified.size} already notified today)`;
      this.logger.log(run.outcome);
      return;
    }

    const lang = scheduledLanguage(await replyLanguageSetting(this.settings));
    const { bodies, note } = await this.wordDrops(candidates, market, today, lang);

    const outcomes: string[] = [];
    for (const c of candidates) {
      const notification = alertNotification(
        c,
        { lang, timeZone: this.timeZone, now },
        bodies.get(c.key),
      );
      outcomes.push(await this.notifier.once(c.key, notification, now));
    }
    run.outcome = [summarize(candidates.length, outcomes), note].filter(Boolean).join('; ');
    this.logger.log(run.outcome);
  }

  /** The agent's wording for the drops, or nothing (and why) if it fails or is late. */
  private async wordDrops(
    candidates: readonly AlertCandidate[],
    market: Parameters<AlertWording['enrich']>[0]['market'],
    date: string,
    lang: Language,
  ): Promise<{ bodies: Map<string, string>; note?: string }> {
    const drops = candidates.filter((c) => c.kind === 'drop');
    if (drops.length === 0) return { bodies: new Map() };
    try {
      return { bodies: await this.wording.enrich({ drops, market, date, lang }) };
    } catch (err) {
      const reason = describeRunError(err);
      this.logger.warn(`alert wording failed, sending the plain text: ${reason}`);
      return { bodies: new Map(), note: `agent wording failed (${reason}); plain text sent` };
    }
  }

  protected override async onFinalFailure(
    _p: Payload,
    reason: string,
    run: RunRecord,
  ): Promise<void> {
    const lang = scheduledLanguage(await replyLanguageSetting(this.settings));
    const outcome = await this.notifier.once(
      alertKey('job-failed', JOB_NAMES.RUN_ALERTS),
      failureNotification('alerts', reason, lang),
    );
    run.outcome = [run.outcome, outcome].filter(Boolean).join('; ');
  }
}

/** "2 alert(s): sent to 1 device(s)", or each distinct outcome when they differ. */
export function summarize(count: number, outcomes: readonly string[]): string {
  const distinct = [...new Set(outcomes)];
  return `${count} alert(s): ${distinct.join(' | ')}`;
}
