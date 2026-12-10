import { Injectable, Logger } from '@nestjs/common';
import {
  AgentOptions,
  alertEnrichmentJsonSchema,
  alertEnrichmentSchema,
  checkInit,
  LANGUAGE_NAMES,
  loadSdk,
  MCP,
  PromptLoader,
  renderMarket,
  type Language,
  type MarketContext,
} from '@agent/agent';
import type { AlertCandidate } from './alert-candidates';

/** News for the cause; recall for what the user said about a holding. No notify_user. */
const ENRICH_TOOLS = [MCP.GET_COMPANY_NEWS, MCP.RECALL];

/** The pushes wait at most this long for the agent's wording. */
export const ENRICH_TIMEOUT_MS = 4 * 60_000;

export interface EnrichRequest {
  drops: readonly AlertCandidate[];
  market: MarketContext;
  date: string;
  lang: Language;
}

/** Port for the optional agent run that words drop alerts (fake in tests). */
export interface AlertWording {
  /** Body per alert key. Throws (or times out) on any failure: the caller falls back. */
  enrich(req: EnrichRequest): Promise<Map<string, string>>;
}

/**
 * The optional enrichment run (scheduled mode, stock-research skill): finds
 * the likely cause of each drop and writes its notification body as
 * structured output. It decides nothing and sends nothing.
 */
@Injectable()
export class AlertEnricher implements AlertWording {
  private readonly logger = new Logger(AlertEnricher.name);
  private readonly prompts = new PromptLoader();

  constructor(private readonly agentOptions: AgentOptions) {}

  async enrich(req: EnrichRequest, timeoutMs = ENRICH_TIMEOUT_MS): Promise<Map<string, string>> {
    const { query } = await loadSdk();
    const options = await this.agentOptions.build('scheduled', {
      skills: ['stock-research'],
      allowedTools: ENRICH_TOOLS,
      outputSchema: alertEnrichmentJsonSchema,
    });
    const prompt = this.prompts.render('run-alerts.task.md', {
      date: req.date,
      drops: req.drops.map((c) => `- key "${c.key}": ${c.line}`).join('\n'),
      market: renderMarket(req.market),
      language: LANGUAGE_NAMES[req.lang],
    });

    const abortController = new AbortController();
    const timer = setTimeout(() => abortController.abort(), timeoutMs);
    try {
      for await (const message of query({ prompt, options: { ...options, abortController } })) {
        checkInit(message, options);
        if (message.type !== 'result') continue;
        this.logger.log(`alert wording: ${message.subtype}, ${message.num_turns} turns`);
        if (message.subtype !== 'success' || message.is_error) {
          throw new Error(`agent run failed: ${message.subtype}`);
        }
        const { items } = alertEnrichmentSchema.parse(message.structured_output);
        return new Map(items.map((i) => [i.key, i.body]));
      }
      throw new Error('agent run ended without a result');
    } catch (err) {
      if (abortController.signal.aborted) {
        throw new Error(`agent run timed out after ${Math.round(timeoutMs / 1000)} s`);
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }
}
