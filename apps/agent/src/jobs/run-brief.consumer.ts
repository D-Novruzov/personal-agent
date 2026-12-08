import { Inject, Injectable } from '@nestjs/common';
import {
  AgentOptions,
  briefOutputJsonSchema,
  briefOutputSchema,
  checkInit,
  deadlineScanQuery,
  loadSdk,
  numberSetting,
  PromptLoader,
  observe,
  prefetchMarket,
  renderMarket,
  renderRecordedSources,
  SETTING_KEYS,
  type BriefOutput,
  type PrefetchOptions,
  type RunObserver,
} from '@agent/agent';
import {
  BRIEF_REPOSITORY,
  DEADLINE_REPOSITORY,
  DEFAULT_DEADLINE_SCAN_DAYS,
  DEFAULT_DEADLINE_WARNING_HOURS,
  DEFAULT_DROP_ALERT_PCT,
  JOB_RUN_REPOSITORY,
  MARKET_DATA,
  SETTINGS_REPOSITORY,
  TOPIC_REPOSITORY,
  WATCHLIST_REPOSITORY,
} from '@agent/core';
import type {
  BriefRepository,
  DeadlineRepository,
  JobRunRepository,
  MarketData,
  SettingsRepository,
  TopicRepository,
  WatchlistRepository,
} from '@agent/core';
import { runBriefPayloadSchema, type RunBriefPayload } from '@agent/contracts';
import { JOB_NAMES } from '@agent/queue';
import { renderDeadlines, renderTopics, renderWatchlist, skillsOf } from './context-blocks';
import { RecordedJob } from './recorded-job';

/** Options for produce(); diagnostics and dry runs (pnpm smoke, evals). */
export interface ProduceOptions {
  observer?: RunObserver;
  /** Tools that are not read-only only describe what they would do. */
  dryRun?: boolean;
  /** Pre-fetch pacing (evals use 0). */
  prefetch?: PrefetchOptions;
}

/**
 * run-brief -> query() (scheduled, morning-brief skill) over all enabled
 * topics. Topics are data (Strategy + Registry): a new row adds a section with
 * no code change. Quotes for the whole watchlist are pre-fetched in code and
 * given to the agent in <market>, so it does not spend turns on them; the
 * agent decides everything else and the consumer stores the structured result.
 */
@Injectable()
export class RunBriefConsumer extends RecordedJob<RunBriefPayload> {
  readonly name = JOB_NAMES.RUN_BRIEF;
  protected readonly schema = runBriefPayloadSchema;
  private readonly prompts = new PromptLoader();

  constructor(
    private readonly agentOptions: AgentOptions,
    @Inject(TOPIC_REPOSITORY) private readonly topics: TopicRepository,
    @Inject(WATCHLIST_REPOSITORY) private readonly watchlist: WatchlistRepository,
    @Inject(DEADLINE_REPOSITORY) private readonly deadlines: DeadlineRepository,
    @Inject(SETTINGS_REPOSITORY) private readonly settings: SettingsRepository,
    @Inject(BRIEF_REPOSITORY) private readonly briefs: BriefRepository,
    @Inject(MARKET_DATA) private readonly market: MarketData,
    @Inject(JOB_RUN_REPOSITORY) jobRuns: JobRunRepository,
  ) {
    super(jobRuns);
  }

  protected async process(payload: RunBriefPayload): Promise<void> {
    const brief = await this.produce(payload);
    if (!brief) return;
    await this.briefs.save(brief.markdown);
    this.logger.log(`brief saved: ${brief.flagged.length} flagged item(s)`);
  }

  /**
   * The agent run for the enabled topics, without saving. Returns null when no
   * topic is enabled.
   */
  async produce(raw: RunBriefPayload, opts: ProduceOptions = {}): Promise<BriefOutput | null> {
    const payload = runBriefPayloadSchema.parse(raw);
    const topics = await this.topics.listEnabled();
    if (topics.length === 0) {
      this.logger.warn('no enabled topics; skipping brief');
      return null;
    }
    const [items, open, all, defaultPct, warningHours, scanDays] = await Promise.all([
      this.watchlist.list(),
      this.deadlines.listOpen(),
      this.deadlines.listAll(),
      numberSetting(this.settings, SETTING_KEYS.alertDropPctDefault, DEFAULT_DROP_ALERT_PCT),
      numberSetting(
        this.settings,
        SETTING_KEYS.deadlineWarningHours,
        DEFAULT_DEADLINE_WARNING_HOURS,
      ),
      numberSetting(this.settings, SETTING_KEYS.deadlineScanDays, DEFAULT_DEADLINE_SCAN_DAYS),
    ]);
    const market = await prefetchMarket(this.market, items, defaultPct, opts.prefetch);

    const { query } = await loadSdk();
    const options = observe(
      await this.agentOptions.build('scheduled', {
        skills: ['morning-brief', ...new Set(topics.flatMap(skillsOf))],
        allowedTools: [...new Set(topics.flatMap((t) => t.allowedTools))],
        outputSchema: briefOutputJsonSchema,
        dryRun: opts.dryRun,
      }),
      opts.observer,
    );
    const prompt = this.prompts.render('run-brief.task.md', {
      date: payload.requestedAt.slice(0, 10),
      topics: renderTopics(topics),
      watchlist: renderWatchlist(items, defaultPct),
      market: renderMarket(market),
      deadlines: renderDeadlines(open),
      warningHours: String(warningHours),
      deadlineQuery: deadlineScanQuery(scanDays),
      recordedSources: renderRecordedSources(all),
    });

    for await (const message of query({ prompt, options })) {
      opts.observer?.onMessage?.(message);
      checkInit(message, options);
      if (message.type !== 'result') continue;
      this.logger.log(`brief run: ${message.subtype}, ${message.num_turns} turns`);
      // Throwing here (before query() itself throws) lets pg-boss record the failure.
      if (message.subtype !== 'success' || message.is_error) {
        throw new Error(`brief run failed: ${message.subtype}`);
      }
      // structured_output was validated against the JSON Schema by the SDK; zod re-checks and types it.
      return briefOutputSchema.parse(message.structured_output);
    }
    throw new Error('brief run ended without a result message');
  }
}
