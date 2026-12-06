import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  AgentRunner,
  briefOutputJsonSchema,
  briefOutputSchema,
  numberSetting,
  PromptLoader,
  SETTING_KEYS,
  type BriefOutput,
} from '@agent/agent';
import {
  BRIEF_REPOSITORY,
  DEADLINE_REPOSITORY,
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
 * run-brief -> AgentRunner (scheduled, morning-brief skill) over all enabled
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
    private readonly runner: AgentRunner,
    @Inject(TOPIC_REPOSITORY) private readonly topics: TopicRepository,
    @Inject(WATCHLIST_REPOSITORY) private readonly watchlist: WatchlistRepository,
    @Inject(DEADLINE_REPOSITORY) private readonly deadlines: DeadlineRepository,
    @Inject(SETTINGS_REPOSITORY) private readonly settings: SettingsRepository,
    @Inject(BRIEF_REPOSITORY) private readonly briefs: BriefRepository,
  ) {}

  async handle(raw: RunBriefPayload): Promise<void> {
    const payload = runBriefPayloadSchema.parse(raw);
    const topics = await this.topics.listEnabled();
    if (topics.length === 0) {
      this.logger.warn('no enabled topics; skipping brief');
      return;
    }
    const [items, open, defaultPct] = await Promise.all([
      this.watchlist.list(),
      this.deadlines.listOpen(),
      numberSetting(this.settings, SETTING_KEYS.alertDropPctDefault, DEFAULT_DROP_ALERT_PCT),
    ]);

    const result = await this.runner.run<BriefOutput>({
      mode: 'scheduled',
      skills: ['morning-brief', ...new Set(topics.flatMap(skillsOf))],
      allowedTools: [...new Set(topics.flatMap((t) => t.allowedTools))],
      prompt: this.prompts.render('run-brief.task.md', {
        date: payload.requestedAt.slice(0, 10),
        topics: renderTopics(topics),
        watchlist: renderWatchlist(items, defaultPct),
        deadlines: renderDeadlines(open),
      }),
      output: { schema: briefOutputJsonSchema, parse: (v) => briefOutputSchema.parse(v) },
    });

    const brief = result.structured!;
    await this.briefs.save(brief.markdown);
    this.logger.log(`brief saved: ${brief.flagged.length} flagged item(s)`);
  }
}
