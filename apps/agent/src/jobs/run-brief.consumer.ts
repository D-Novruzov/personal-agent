import { Inject, Injectable, Logger } from '@nestjs/common';
import { AgentRunner, PromptLoader } from '@agent/agent';
import { TOPIC_REPOSITORY } from '@agent/core';
import type { JobHandler, Topic, TopicRepository } from '@agent/core';
import { runBriefPayloadSchema, type RunBriefPayload } from '@agent/contracts';
import { JOB_NAMES } from '@agent/queue';

/** Tools every brief run needs regardless of topic. */
const BRIEF_TOOLS = ['save_brief', 'notify_user'];

const skillsOf = (t: Topic) =>
  t.skill
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

/**
 * run-brief -> AgentRunner (scheduled, morning-brief skill) over all enabled
 * topics. Topics are data (Strategy + Registry): a new row is a new section,
 * with no code change. The agent decides which tools to call.
 */
@Injectable()
export class RunBriefConsumer implements JobHandler<RunBriefPayload> {
  readonly name = JOB_NAMES.RUN_BRIEF;
  private readonly logger = new Logger(RunBriefConsumer.name);
  private readonly prompts = new PromptLoader();

  constructor(
    private readonly runner: AgentRunner,
    @Inject(TOPIC_REPOSITORY) private readonly topics: TopicRepository,
  ) {}

  async handle(raw: RunBriefPayload): Promise<void> {
    const payload = runBriefPayloadSchema.parse(raw);
    const topics = await this.topics.listEnabled();
    if (topics.length === 0) {
      this.logger.warn('no enabled topics; skipping brief');
      return;
    }

    const result = await this.runner.run({
      mode: 'scheduled',
      skill: ['morning-brief', ...new Set(topics.flatMap(skillsOf))],
      allowedTools: [...new Set([...BRIEF_TOOLS, ...topics.flatMap((t) => t.allowedTools)])],
      prompt: this.prompts.render('run-brief.task.md', {
        date: payload.requestedAt.slice(0, 10),
        topics: topics
          .map(
            (t) =>
              `### ${t.name}\n- skills: ${skillsOf(t).join(', ')}\n- instructions: ${t.instructions}`,
          )
          .join('\n\n'),
      }),
    });
    if (result.isError) throw new Error(`brief run failed: ${result.text}`);
  }
}
