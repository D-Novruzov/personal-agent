import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  AgentOptions,
  briefOutputJsonSchema,
  briefOutputSchema,
  checkInit,
  loadSdk,
  numberSetting,
  PromptLoader,
  observe,
  SETTING_KEYS,
  type BriefOutput,
  type RunObserver,
} from '@agent/agent';
import {
  BRIEF_REPOSITORY,
  DEADLINE_REPOSITORY,
  DEFAULT_DEADLINE_WARNING_HOURS,
  DEFAULT_DROP_ALERT_PCT,
  SETTINGS_REPOSITORY,
  TOPIC_REPOSITORY,
  WATCHLIST_REPOSITORY,
} from '@agent/core';
import type {
  BriefRepository,
  DeadlineRepository,
  JobHandler,
  SettingsRepository,
  TopicRepository,
  WatchlistRepository,
} from '@agent/core';
import { runBriefPayloadSchema, type RunBriefPayload } from '@agent/contracts';
import { JOB_NAMES } from '@agent/queue';
import { renderDeadlines, renderTopics, renderWatchlist, skillsOf } from './context-blocks';

/**
 * run-brief -> query() (scheduled, morning-brief skill) over all enabled
 * topics. Topics are data (Strategy + Registry): a new row adds a section with
 * no code change. The agent decides which tools to call; the consumer only
 * assembles context, starts the run and stores the structured result.
 */
@Injectable()
export class RunBriefConsumer implements JobHandler<RunBriefPayload> {
  readonly name = JOB_NAMES.RUN_BRIEF;
  private readonly logger = new Logger(RunBriefConsumer.name);
  private readonly prompts = new PromptLoader();

  constructor(
    private readonly agentOptions: AgentOptions,
    @Inject(TOPIC_REPOSITORY) private readonly topics: TopicRepository,
    @Inject(WATCHLIST_REPOSITORY) private readonly watchlist: WatchlistRepository,
    @Inject(DEADLINE_REPOSITORY) private readonly deadlines: DeadlineRepository,
    @Inject(SETTINGS_REPOSITORY) private readonly settings: SettingsRepository,
    @Inject(BRIEF_REPOSITORY) private readonly briefs: BriefRepository,
  ) {}

  async handle(raw: RunBriefPayload): Promise<void> {
    const brief = await this.produce(raw);
    if (!brief) return;
    await this.briefs.save(brief.markdown);
    this.logger.log(`brief saved: ${brief.flagged.length} flagged item(s)`);
  }

  /**
   * The agent run for the enabled topics, without saving. Returns null when no
   * topic is enabled. `observer` is for diagnostics (pnpm smoke) only.
   */
  async produce(raw: RunBriefPayload, observer?: RunObserver): Promise<BriefOutput | null> {
    const payload = runBriefPayloadSchema.parse(raw);
    const topics = await this.topics.listEnabled();
    if (topics.length === 0) {
      this.logger.warn('no enabled topics; skipping brief');
      return null;
    }
    const [items, open, defaultPct, warningHours] = await Promise.all([
      this.watchlist.list(),
      this.deadlines.listOpen(),
      numberSetting(this.settings, SETTING_KEYS.alertDropPctDefault, DEFAULT_DROP_ALERT_PCT),
      numberSetting(
        this.settings,
        SETTING_KEYS.deadlineWarningHours,
        DEFAULT_DEADLINE_WARNING_HOURS,
      ),
    ]);

    const { query } = await loadSdk();
    const options = observe(
      await this.agentOptions.build('scheduled', {
        skills: ['morning-brief', ...new Set(topics.flatMap(skillsOf))],
        allowedTools: [...new Set(topics.flatMap((t) => t.allowedTools))],
        outputSchema: briefOutputJsonSchema,
      }),
      observer,
    );
    const prompt = this.prompts.render('run-brief.task.md', {
      date: payload.requestedAt.slice(0, 10),
      topics: renderTopics(topics),
      watchlist: renderWatchlist(items, defaultPct),
      deadlines: renderDeadlines(open),
      warningHours: String(warningHours),
    });

    for await (const message of query({ prompt, options })) {
      observer?.onMessage?.(message);
      checkInit(message, options);
      if (message.type !== 'result') continue;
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
