import type { PromptLoader } from '../prompts';
import type { AgentDefinition } from '../sdk';
import { qualify } from '../tool-registry';

/** Read-only tools the researcher may use, on top of web search/fetch. */
export const RESEARCHER_READ_TOOLS = [
  'search_emails',
  'get_email',
  'get_quote',
  'get_company_news',
  'get_earnings',
] as const;

/**
 * Subagent: researcher. Digs through web + read tools in its own context
 * window and hands back only a short summary — the main agent's context
 * never sees the raw pages.
 */
export function researcherAgent(prompts: PromptLoader): AgentDefinition {
  return {
    description:
      'Research a question using the web and read-only email/market tools. Returns a short, sourced summary. Use for anything needing several lookups.',
    tools: [...RESEARCHER_READ_TOOLS.map(qualify), 'WebSearch', 'WebFetch'],
    prompt: prompts.load('researcher.agent.md'),
    maxTurns: 12,
  };
}
