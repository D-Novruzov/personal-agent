import { Logger } from '@nestjs/common';
import type { ActionRepository } from '@agent/core';
import { researcherAgent } from './agents/researcher';
import { SdkEventMapper, type AgentEvent } from './events';
import { actionStatusHook, outputPrunerHook, SEND_EMAIL_MATCHER, sendGuardHook } from './hooks';
import { buildMcpServer } from './mcp-server';
import type { RunMode } from './modes';
import { SKILLS_PLUGIN_NAME, AGENT_PACKAGE_ROOT } from './paths';
import { PromptLoader } from './prompts';
import { BUILTIN_TOOLS, USES_SKILLS_AND_SUBAGENTS } from './run-profiles';
import {
  loadSdk,
  type AgentSdk,
  type HookCallbackMatcher,
  type HookEvent,
  type SdkOptions,
} from './sdk';
import { buildSdkEnv } from './sdk-env';
import { MCP_SERVER_NAME, type ToolRegistry } from './tool-registry';

export interface RunRequest {
  mode: RunMode;
  /** The user turn (chat) or the task description (scheduled / execute-action). */
  prompt: string;
  /** Skill(s) to enable, by SKILL.md name (e.g. "morning-brief"). */
  skill?: string | string[];
  /** Short tool names to narrow the profile further (e.g. a topic's allowedTools). */
  allowedTools?: readonly string[];
  /** Overrides prompts/<mode>.system.md. */
  systemPrompt?: string;
  /** Continue a chat session (session-only; no history in our DB). */
  resume?: string;
  /** execute-action only: the APPROVED action this run may send. */
  actionId?: string;
  onEvent?: (event: AgentEvent) => void;
  signal?: AbortSignal;
}

export interface RunResult {
  sessionId: string;
  text: string;
  isError: boolean;
}

export interface AgentRunnerConfig {
  env: NodeJS.ProcessEnv;
  model?: string;
  maxTurns?: Partial<Record<RunMode, number>>;
}

const DEFAULT_MAX_TURNS: Record<RunMode, number> = { chat: 20, scheduled: 40, 'execute-action': 3 };

/**
 * The single wrapper around the Agent SDK's query(). Every agent run in the
 * system — chat, scheduled briefs/alerts, approved sends — goes through here,
 * so tools, permissions, hooks, skills and auth are configured in ONE place.
 */
export class AgentRunner {
  private readonly logger = new Logger(AgentRunner.name);

  constructor(
    private readonly registry: ToolRegistry,
    private readonly actions: ActionRepository,
    private readonly config: AgentRunnerConfig,
    private readonly prompts: PromptLoader = new PromptLoader(),
    private readonly sdkLoader: () => Promise<AgentSdk> = loadSdk,
  ) {}

  /** Pure: the SDK options for a request (exposed for tests and debugging). */
  buildOptions(sdk: AgentSdk, req: RunRequest): SdkOptions {
    const { mode } = req;
    if (mode === 'execute-action' && !req.actionId)
      throw new Error('execute-action requires actionId');
    if (mode !== 'chat' && req.resume) throw new Error('only chat runs can resume a session');

    const tools = this.registry.forMode(mode, req.allowedTools);
    const ctx = { mode, actionId: req.actionId };
    const withSkills = USES_SKILLS_AND_SUBAGENTS[mode];
    const skills = withSkills
      ? [req.skill ?? []].flat().map((s) => `${SKILLS_PLUGIN_NAME}:${s}`)
      : [];

    const hooks: Partial<Record<HookEvent, HookCallbackMatcher[]>> = {
      PreToolUse: [
        {
          matcher: SEND_EMAIL_MATCHER,
          hooks: [sendGuardHook({ ...ctx, actions: this.actions })],
          onFailure: 'block',
        },
      ],
      PostToolUse: [
        { hooks: [outputPrunerHook()] },
        {
          matcher: SEND_EMAIL_MATCHER,
          hooks: [actionStatusHook({ ...ctx, actions: this.actions })],
        },
      ],
      PostToolUseFailure: [
        {
          matcher: SEND_EMAIL_MATCHER,
          hooks: [actionStatusHook({ ...ctx, actions: this.actions })],
        },
      ],
    };

    return {
      systemPrompt: req.systemPrompt ?? this.prompts.system(mode),
      model: this.config.model,
      maxTurns: this.config.maxTurns?.[mode] ?? DEFAULT_MAX_TURNS[mode],
      // Auth + isolation: only CLAUDE_CODE_OAUTH_TOKEN, PATH, HOME reach the child.
      env: buildSdkEnv(this.config.env),
      settingSources: [],
      // Built-ins are an explicit allow-list; everything not listed is denied.
      tools: [...BUILTIN_TOOLS[mode]],
      allowedTools: [
        ...tools.map((t) => `mcp__${MCP_SERVER_NAME}__${t.name}`),
        ...BUILTIN_TOOLS[mode],
      ],
      permissionMode: 'dontAsk',
      mcpServers: { [MCP_SERVER_NAME]: buildMcpServer(sdk, tools, ctx) },
      hooks,
      agents: withSkills ? { researcher: researcherAgent(this.prompts) } : undefined,
      plugins: withSkills
        ? [{ type: 'local', path: AGENT_PACKAGE_ROOT, skipMcpDiscovery: true }]
        : undefined,
      skills: withSkills ? skills : undefined,
      // Chat is session-only (transcript on local disk for resume, never in our DB).
      persistSession: mode === 'chat',
      resume: req.resume,
      includePartialMessages: mode === 'chat',
    };
  }

  async run(req: RunRequest): Promise<RunResult> {
    const sdk = await this.sdkLoader();
    const abortController = new AbortController();
    req.signal?.addEventListener('abort', () => abortController.abort(), { once: true });

    const options = { ...this.buildOptions(sdk, req), abortController };
    const mapper = new SdkEventMapper();
    this.logger.log(`run start mode=${req.mode} skill=${[req.skill ?? '-'].flat().join(',')}`);

    try {
      for await (const msg of sdk.query({ prompt: req.prompt, options })) {
        for (const event of mapper.map(msg)) req.onEvent?.(event);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      req.onEvent?.({ type: 'error', message });
      return { sessionId: mapper.sessionId ?? '', text: message, isError: true };
    }

    this.logger.log(`run end mode=${req.mode} error=${mapper.isError}`);
    return { sessionId: mapper.sessionId ?? '', text: mapper.resultText, isError: mapper.isError };
  }
}
