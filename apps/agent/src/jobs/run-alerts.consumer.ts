import { Inject, Injectable } from '@nestjs/common';
import {
  AgentOptions,
  appTimeZone,
  checkInit,
  loadSdk,
  MCP,
  PromptLoader,
  prefetchMarket,
  renderMarket,
} from '@agent/agent';
import {
  ALERT_SENT_REPOSITORY,
  JOB_RUN_REPOSITORY,
  localDate,
  MARKET_DATA,
  WATCHLIST_REPOSITORY,
} from '@agent/core';
import type {
  AlertSentRepository,
  JobRunRepository,
  MarketData,
  WatchlistRepository,
} from '@agent/core';
import { runAlertsPayloadSchema } from '@agent/contracts';
import type { z } from 'zod';
import { JOB_NAMES } from '@agent/queue';
import { alertCandidates } from './alert-candidates';
import { RecordedJob } from './recorded-job';

/** The agent only explains and writes: news for the cause, notify_user to send. */
const ALERT_TOOLS = [MCP.GET_COMPANY_NEWS, MCP.NOTIFY_USER, MCP.RECALL];

type Payload = z.output<typeof runAlertsPayloadSchema>;

/**
 * run-alerts. Every decision is made in code: quotes for the watchlist are
 * pre-fetched and DropAlertRule is applied (no drop alerts while markets are
 * closed); due and overdue deadlines come from the scheduler's rules; items
 * already notified today are dropped (AlertSent). Only if something is left
 * does the agent run (scheduled, stock-research skill), to find the cause of
 * each drop and write ONE notification.
 */
@Injectable()
export class RunAlertsConsumer extends RecordedJob<Payload> {
  readonly name = JOB_NAMES.RUN_ALERTS;
  protected readonly schema = runAlertsPayloadSchema;
  private readonly prompts = new PromptLoader();
  private readonly timeZone = appTimeZone(process.env);

  constructor(
    private readonly agentOptions: AgentOptions,
    @Inject(WATCHLIST_REPOSITORY) private readonly watchlist: WatchlistRepository,
    @Inject(MARKET_DATA) private readonly market: MarketData,
    @Inject(ALERT_SENT_REPOSITORY) private readonly alertsSent: AlertSentRepository,
    @Inject(JOB_RUN_REPOSITORY) jobRuns: JobRunRepository,
  ) {
    super(jobRuns);
  }

  protected async process(p: Payload): Promise<void> {
    // Thresholds as the scheduler computed them at tick time (default + per-ticker overrides).
    const items = (await this.watchlist.list()).map((i) => ({
      ...i,
      dropAlertPct: p.dropAlert.overrides[i.ticker] ?? i.dropAlertPct,
    }));
    const market = await prefetchMarket(this.market, items, p.dropAlert.defaultPct);

    const today = localDate(new Date(), this.timeZone);
    const keys = alertCandidates(market, p).map((c) => c.key);
    const notified = new Set(await this.alertsSent.sentOn(keys, today));
    const candidates = alertCandidates(market, p, notified);
    if (candidates.length === 0) {
      this.logger.log(
        `nothing new to notify (${market.marketsOpenToday ? 'markets open' : 'markets closed'}, ${notified.size} already notified today)`,
      );
      return;
    }

    const { query } = await loadSdk();
    const options = await this.agentOptions.build('scheduled', {
      skills: ['stock-research'],
      allowedTools: ALERT_TOOLS,
    });
    const prompt = this.prompts.render('run-alerts.task.md', {
      date: today,
      market: renderMarket(market),
      alerts: candidates.map((c) => `- ${c.line}`).join('\n'),
      about: JSON.stringify(candidates.map((c) => ({ kind: c.kind, subject: c.subject }))),
    });

    for await (const message of query({ prompt, options })) {
      checkInit(message, options);
      if (message.type !== 'result') continue;
      this.logger.log(`alerts run: ${message.subtype}, ${message.num_turns} turns`);
      if (message.subtype !== 'success' || message.is_error) {
        throw new Error(`alerts run failed: ${message.subtype}`);
      }
    }
  }
}
