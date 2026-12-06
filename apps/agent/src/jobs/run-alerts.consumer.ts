import { Inject, Injectable } from '@nestjs/common';
import { AgentRunner, MCP, PromptLoader } from '@agent/agent';
import { WATCHLIST_REPOSITORY } from '@agent/core';
import type { JobHandler, WatchlistRepository } from '@agent/core';
import { runAlertsPayloadSchema, type RunAlertsPayload } from '@agent/contracts';
import { JOB_NAMES } from '@agent/queue';
import { renderWatchlist } from './context-blocks';

const ALERT_TOOLS = [MCP.GET_QUOTE, MCP.GET_COMPANY_NEWS, MCP.NOTIFY_USER, MCP.RECALL];

/**
 * run-alerts -> AgentRunner (scheduled, stock-research skill). Due deadlines
 * were computed by the scheduler's alert rules; drop alerts are evaluated by
 * get_quote. The agent decides what is worth a notification.
 */
@Injectable()
export class RunAlertsConsumer implements JobHandler<RunAlertsPayload> {
  readonly name = JOB_NAMES.RUN_ALERTS;
  private readonly prompts = new PromptLoader();

  constructor(
    private readonly runner: AgentRunner,
    @Inject(WATCHLIST_REPOSITORY) private readonly watchlist: WatchlistRepository,
  ) {}

  async handle(raw: RunAlertsPayload): Promise<void> {
    const p = runAlertsPayloadSchema.parse(raw);
    const items = await this.watchlist.list();
    const deadlines = p.dueDeadlines.length
      ? p.dueDeadlines.map((d) => `- ${d.title} — due ${d.dueAt}`).join('\n')
      : '- none';

    await this.runner.run({
      mode: 'scheduled',
      skills: ['stock-research'],
      allowedTools: ALERT_TOOLS,
      prompt: this.prompts.render('run-alerts.task.md', {
        date: p.requestedAt.slice(0, 10),
        defaultPct: String(p.dropAlert.defaultPct),
        watchlist: renderWatchlist(items, p.dropAlert.defaultPct),
        warningHours: String(p.deadlineWarningHours),
        deadlines,
      }),
    });
  }
}
