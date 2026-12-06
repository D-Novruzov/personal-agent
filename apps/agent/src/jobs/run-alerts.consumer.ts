import { Injectable } from '@nestjs/common';
import { AgentRunner, PromptLoader } from '@agent/agent';
import type { JobHandler } from '@agent/core';
import { runAlertsPayloadSchema, type RunAlertsPayload } from '@agent/contracts';
import { JOB_NAMES } from '@agent/queue';

const ALERT_TOOLS = ['get_quote', 'get_company_news', 'notify_user', 'recall'];

/**
 * run-alerts -> AgentRunner (scheduled, stock-research skill). Thresholds and
 * due deadlines were computed by the scheduler's alert rules; the agent checks
 * quotes and decides what is worth a notification.
 */
@Injectable()
export class RunAlertsConsumer implements JobHandler<RunAlertsPayload> {
  readonly name = JOB_NAMES.RUN_ALERTS;
  private readonly prompts = new PromptLoader();

  constructor(private readonly runner: AgentRunner) {}

  async handle(raw: RunAlertsPayload): Promise<void> {
    const p = runAlertsPayloadSchema.parse(raw);
    const deadlines = p.dueDeadlines.length
      ? p.dueDeadlines.map((d) => `   - ${d.title} (due ${d.dueAt})`).join('\n')
      : '   - none';

    const result = await this.runner.run({
      mode: 'scheduled',
      skill: 'stock-research',
      allowedTools: ALERT_TOOLS,
      prompt: this.prompts.render('run-alerts.task.md', {
        date: p.requestedAt.slice(0, 10),
        defaultPct: String(p.dropAlert.defaultPct),
        overrides: JSON.stringify(p.dropAlert.overrides),
        warningHours: String(p.deadlineWarningHours),
        deadlines,
      }),
    });
    if (result.isError) throw new Error(`alerts run failed: ${result.text}`);
  }
}
