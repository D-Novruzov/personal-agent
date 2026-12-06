import { Logger } from '@nestjs/common';
import type { ActionRepository } from '@agent/core';
import { researcherAgent } from './agents/researcher';
import { AgentRunError, errorCodeFor } from './errors';
import { SdkEventMapper, type AgentEvent, type InitInfo } from './events';
import {
  actionStatusHook,
  OUTPUT_PRUNER_MATCHER,
  outputPrunerHook,
  SEND_EMAIL_MATCHER,
  sendGuardHook,
} from './hooks';
import { buildMcpServer } from './mcp-server';
import type { RunMode } from './modes';
import { PromptLoader } from './prompts';
import {
  BUILTIN_TOOLS,
  DISALLOWED_TOOLS,
  MAX_BUDGET_USD,
  MAX_TURNS,
  SKILLS,
  type SkillName,
} from './run-profiles';
import {
  loadSdk,
  type AgentSdk,
  type HookCallbackMatcher,
  type HookEvent,
  type SdkOptions,
} from './sdk';
import { buildSdkEnv } from './sdk-env';
import { BUILTIN, MCP_SERVER_NAME, mcpName } from './tool-names';
import type { ToolRegistry } from './tool-registry';

/** A remembered fact, injected as a <facts> block at the start of each new run. */
export interface Fact {
  key: string;
  value: string;
}

/** Structured final output (structured-outputs docs). */
export interface OutputSpec<T> {
  /** JSON Schema draft-07. */
  schema: Record<string, unknown>;
  /** Re-validates result.structured_output into a typed value; throws if invalid. */
  parse: (value: unknown) => T;
}

export interface RunRequest<T = never> {
  mode: RunMode;
  /** The user turn (chat) or the task description (scheduled / execute-action). */
  prompt: string;
  /** scheduled only: skills this run needs (chat gets all, execute-action none). */
  skills?: readonly SkillName[];
  /** Full mcp__agent__* names that narrow the profile (e.g. a topic's tools). */
  allowedTools?: readonly string[];
  /** Overrides prompts/<mode>.system.md. */
  systemPrompt?: string;
  /** chat only: continue a session (session-only; no history in our DB). */
  resume?: string;
  /** execute-action only: the APPROVED action this run may send. */
  actionId?: string;
  output?: OutputSpec<T>;
  onEvent?: (event: AgentEvent) => void;
  signal?: AbortSignal;
}

export interface RunResult<T = never> {
  sessionId: string;
  text: string;
  /** Present when the request had `output`. */
  structured?: T;
}

export interface AgentRunnerConfig {
  env: NodeJS.ProcessEnv;
  /** Directory with .claude/skills; becomes the SDK cwd (settingSources: ['project']). */
  agentHome: string;
  /** Model per mode and for the researcher; undefined = SDK default. */
  models?: Partial<Record<RunMode | 'researcher', string>>;
  /** Remembered facts for the <facts> block. */
  facts?: () => Promise<Fact[]>;
}

const FACTS_MAX_CHARS = 1_500;

/** Renders the persistent-facts block that replaces conversation history. */
export function factsBlock(facts: readonly Fact[]): string {
  if (facts.length === 0) return '';
  const lines: string[] = [];
  let size = 0;
  for (const f of facts) {
    const line = `- ${f.key}: ${f.value}`;
    if (size + line.length > FACTS_MAX_CHARS) break;
    lines.push(line);
    size += line.length;
  }
  return `<facts>\n${lines.join('\n')}\n</facts>\n\n`;
}

/**
 * The single wrapper around the Agent SDK's query(). Every run — chat,
 * scheduled briefs/alerts, approved sends — goes through here, so tools,
 * permissions, hooks, skills, subagents and auth are configured in ONE place.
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
  buildOptions(sdk: AgentSdk, req: RunRequest<unknown>): SdkOptions {
    const { mode } = req;
    if (mode === 'execute-action' && !req.actionId)
      throw new Error('execute-action requires actionId');
    if (mode !== 'chat' && req.resume) throw new Error('only chat runs can resume a session');
    if (mode !== 'scheduled' && req.skills)
      throw new Error('only scheduled runs choose skills per request');

    const tools = this.registry.forMode(mode, req.allowedTools);
    const ctx = { mode, actionId: req.actionId };
    const skillSetting = SKILLS[mode];
    const skills = skillSetting === 'per-request' ? [...(req.skills ?? [])] : [...skillSetting];
    const builtins = BUILTIN_TOOLS[mode].filter((t) => t !== BUILTIN.SKILL || skills.length > 0);
    const delegates = builtins.includes(BUILTIN.AGENT);

    const hooks: Partial<Record<HookEvent, HookCallbackMatcher[]>> = {
      PreToolUse: [
        {
          matcher: SEND_EMAIL_MATCHER,
          hooks: [sendGuardHook({ ...ctx, actions: this.actions })],
          onFailure: 'block',
        },
      ],
      PostToolUse: [
        { matcher: OUTPUT_PRUNER_MATCHER, hooks: [outputPrunerHook()] },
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
      model: this.config.models?.[mode],
      maxTurns: MAX_TURNS[mode],
      maxBudgetUsd: MAX_BUDGET_USD[mode],
      // Auth + isolation: only the OAuth token, PATH, HOME and the subagent caps.
      env: buildSdkEnv(this.config.env),
      // Skills from <agentHome>/.claude/skills; never 'user' (nothing from ~/.claude).
      cwd: this.config.agentHome,
      settingSources: ['project'],
      skills,
      // `tools: []` removes every built-in; add back only what this mode needs.
      tools: builtins,
      allowedTools: [
        ...tools.map((t) => mcpName(t.name)),
        ...builtins,
        ...(req.output ? [BUILTIN.STRUCTURED_OUTPUT] : []),
      ],
      disallowedTools: [...DISALLOWED_TOOLS[mode]],
      permissionMode: 'dontAsk',
      mcpServers: { [MCP_SERVER_NAME]: buildMcpServer(sdk, tools, ctx) },
      hooks,
      agents: delegates
        ? { researcher: researcherAgent(this.prompts, this.config.models?.researcher) }
        : undefined,
      outputFormat: req.output ? { type: 'json_schema', schema: req.output.schema } : undefined,
      // Chat is session-only: the transcript lives in the SDK for resume, never in our DB.
      persistSession: mode === 'chat',
      resume: req.resume,
      includePartialMessages: mode === 'chat',
    };
  }

  /**
   * Runs one query(). Throws {@link AgentRunError} when the run doesn't end
   * with a usable success result. Events (incl. an 'error' event) are emitted
   * before it throws, so streaming callers need no extra handling.
   */
  async run<T = never>(req: RunRequest<T>): Promise<RunResult<T>> {
    const sdk = await this.sdkLoader();
    const abortController = new AbortController();
    req.signal?.addEventListener('abort', () => abortController.abort(), { once: true });

    const facts = req.resume ? '' : factsBlock((await this.config.facts?.()) ?? []);
    const options = { ...this.buildOptions(sdk, req as RunRequest<unknown>), abortController };
    const mapper = new SdkEventMapper();
    let initChecked = false;
    this.logger.log(`run start mode=${req.mode}`);

    try {
      for await (const msg of sdk.query({ prompt: facts + req.prompt, options })) {
        for (const event of mapper.map(msg)) req.onEvent?.(event);
        if (mapper.init && !initChecked) {
          initChecked = true;
          this.checkInit(mapper.init, options.skills as string[]);
        }
      }
    } catch (err) {
      // query() throws after yielding an error result; that result is handled below.
      if (!mapper.result) {
        const message = err instanceof Error ? err.message : String(err);
        req.onEvent?.({ type: 'error', message });
        throw new AgentRunError(
          abortController.signal.aborted ? 'aborted' : 'sdk',
          message,
          mapper.sessionId,
        );
      }
    }

    const result = mapper.result;
    if (!result)
      throw new AgentRunError('sdk', 'run ended without a result message', mapper.sessionId);
    if (result.isError) {
      const code = result.subtype === 'success' ? 'execution' : errorCodeFor(result.subtype);
      this.logger.warn(`run failed mode=${req.mode} code=${code}`);
      throw new AgentRunError(code, result.text || result.subtype, mapper.sessionId);
    }

    let structured: T | undefined;
    if (req.output) {
      if (result.structuredOutput === undefined) {
        throw new AgentRunError(
          'structured_output',
          'success without structured_output',
          mapper.sessionId,
        );
      }
      try {
        structured = req.output.parse(result.structuredOutput);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        throw new AgentRunError(
          'structured_output',
          `structured_output invalid: ${message}`,
          mapper.sessionId,
        );
      }
    }

    this.logger.log(`run end mode=${req.mode}`);
    return { sessionId: mapper.sessionId ?? '', text: result.text, structured };
  }

  /**
   * skills docs, "Confirm skills loaded": check the init message's skills array.
   * Warns about missing skills and an MCP server that didn't connect.
   */
  private checkInit(init: InitInfo, wantedSkills: readonly string[]): void {
    const missing = wantedSkills.filter((s) => !init.skills.includes(s));
    if (missing.length) this.logger.warn(`skills not loaded: ${missing.join(', ')}`);
    const server = init.mcpServers.find((m) => m.name === MCP_SERVER_NAME);
    if (server && server.status !== 'connected') {
      this.logger.warn(`mcp server ${MCP_SERVER_NAME} status=${server.status}`);
    }
    this.logger.log(
      `init: model=${init.model} tools=${init.tools.length} skills=[${init.skills.join(', ')}]`,
    );
  }
}
