import type { PromptLoader } from '../prompts';
import type { AgentDefinition } from '../sdk';
import { BUILTIN, MCP } from '../tool-names';

/** Read-only tools the researcher may use, on top of web search/fetch. */
export const RESEARCHER_TOOLS = [
  MCP.SEARCH_EMAILS,
  MCP.GET_EMAIL,
  MCP.GET_QUOTE,
  MCP.GET_QUOTES,
  MCP.GET_COMPANY_NEWS,
  MCP.GET_EARNINGS,
  BUILTIN.WEB_SEARCH,
  BUILTIN.WEB_FETCH,
] as const;

/**
 * Subagent `researcher` (subagents docs: programmatic AgentDefinition).
 * Runs in its own context window and returns only a short summary. It gets no
 * parent context — the parent must put everything it needs in the Agent prompt.
 */
export function researcherAgent(prompts: PromptLoader, model?: string): AgentDefinition {
  return {
    description:
      'Research one question that needs several lookups or the web (news behind a price move, background on a sender or a topic). Give it the full question and all context it needs; it returns at most 8 sourced bullet points.',
    prompt: prompts.load('researcher.agent.md'),
    tools: [...RESEARCHER_TOOLS],
    // Explicit: no skills for the subagent (it has no Skill tool either).
    skills: [],
    model: model ?? 'inherit',
    maxTurns: 12,
  };
}
