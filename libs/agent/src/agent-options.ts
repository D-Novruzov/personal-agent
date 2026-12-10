import { Logger } from '@nestjs/common';
import { DEFAULT_DEADLINE_SCAN_DAYS, type ActionRepository } from '@agent/core';
import { researcherAgent } from './agents/researcher';
import {
  actionStatusHook,
  OUTPUT_PRUNER_MATCHER,
  outputPrunerHook,
  SEND_EMAIL_MATCHER,
  sendGuardHook,
  SKILL_MATCHER,
  skillGuardHook,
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
  type SdkMessage,
  type SdkOptions,
} from './sdk';
import { deadlineScanQuery } from './deadline-scan';
import { DEFAULT_REPLY_LANGUAGE, replyLanguagePromptValue } from './language';
import type { ReplyLanguage } from '@agent/contracts';
import { buildSdkEnv } from './sdk-env';
import { BUILTIN, MCP_SERVER_NAME, mcpName } from './tool-names';
import type { ToolRegistry } from './tool-registry';

/** A remembered fact, added to the system prompt as a <facts> block. */
export interface Fact {
  key: string;
  value: string;
}

/** Per-call inputs; everything else comes from the mode's run profile. */
export interface AgentOptionsRequest {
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
  /** Structured output: a JSON Schema (draft-07) for result.structured_output. */
  outputSchema?: Record<string, unknown>;
  /**
   * chat/scheduled: tools that are not read-only only describe what they
   * would do ("DRY RUN: would …"). pnpm smoke always sets it.
   */
  dryRun?: boolean;
}

export interface AgentOptionsConfig {
  env: NodeJS.ProcessEnv;
  /** Directory with .claude/skills; becomes the SDK cwd (settingSources: ['project']). */
  agentHome: string;
  /** Model per mode and for the researcher; undefined = SDK default. */
  models?: Partial<Record<RunMode | 'researcher', string>>;
  /** Remembered facts for the <facts> block. */
  facts?: () => Promise<Fact[]>;
  /** Settings.deadlineScanDays: the chat prompt's default deadline-search window. */
  deadlineScanDays?: () => Promise<number>;
  /** Settings.replyLanguage: {{replyLanguage}} in the chat and scheduled system prompts. */
  replyLanguage?: () => Promise<ReplyLanguage>;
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
  return `<facts>\n${lines.join('\n')}\n</facts>`;
}

/**
 * Builds the `options` for `query({ prompt, options })` per run mode.
 *
 * Callers call `query()` themselves, exactly as in the SDK docs. What they must
 * NOT do is build options by hand: permissions (`tools`, `allowedTools`,
 * `disallowedTools`, `permissionMode: 'dontAsk'`), the sendGuard hook, the env
 * and the skills/cwd setup are the guarantees of this app and live only here.
 */
export class AgentOptions {
  constructor(
    private readonly registry: ToolRegistry,
    private readonly actions: ActionRepository,
    private readonly config: AgentOptionsConfig,
    private readonly prompts: PromptLoader = new PromptLoader(),
    private readonly sdkLoader: () => Promise<AgentSdk> = loadSdk,
  ) {}

  async build(mode: RunMode, req: AgentOptionsRequest = {}): Promise<SdkOptions> {
    if (mode === 'execute-action' && !req.actionId)
      throw new Error('execute-action requires actionId');
    if (mode !== 'chat' && req.resume) throw new Error('only chat runs can resume a session');
    if (mode !== 'scheduled' && req.skills)
      throw new Error('only scheduled runs choose skills per request');
    if (mode === 'execute-action' && req.dryRun)
      throw new Error('execute-action has no dry run: it only runs for an approved action');

    const sdk = await this.sdkLoader();
    const tools = this.registry.forMode(mode, req.allowedTools);
    const ctx = { mode, actionId: req.actionId, dryRun: req.dryRun === true };
    // Always an explicit list: the mode's skills, narrowed per request for scheduled runs.
    const skills =
      mode === 'scheduled'
        ? SKILLS.scheduled.filter((s) => (req.skills ?? []).includes(s))
        : [...SKILLS[mode]];
    const builtins = BUILTIN_TOOLS[mode].filter((t) => t !== BUILTIN.SKILL || skills.length > 0);
    const delegates = builtins.includes(BUILTIN.AGENT);

    const facts = mode === 'execute-action' ? '' : factsBlock((await this.config.facts?.()) ?? []);
    const systemPrompt = [req.systemPrompt ?? (await this.systemPrompt(mode)), facts]
      .filter(Boolean)
      .join('\n\n');

    const hooks: Partial<Record<HookEvent, HookCallbackMatcher[]>> = {
      PreToolUse: [
        { matcher: SKILL_MATCHER, hooks: [skillGuardHook(skills)], onFailure: 'block' },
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
      systemPrompt,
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
        ...(req.outputSchema ? [BUILTIN.STRUCTURED_OUTPUT] : []),
      ],
      disallowedTools: [...DISALLOWED_TOOLS[mode]],
      permissionMode: 'dontAsk',
      mcpServers: { [MCP_SERVER_NAME]: buildMcpServer(sdk, tools, ctx) },
      hooks,
      agents: delegates
        ? { researcher: researcherAgent(this.prompts, this.config.models?.researcher) }
        : undefined,
      outputFormat: req.outputSchema
        ? { type: 'json_schema', schema: req.outputSchema }
        : undefined,
      // Chat is session-only: the transcript lives in the SDK for resume, never in our DB.
      persistSession: mode === 'chat',
      resume: req.resume,
      includePartialMessages: mode === 'chat',
    };
  }

  /**
   * prompts/<mode>.system.md. chat and scheduled get the reply language
   * ("auto" means English for scheduled runs); chat also its default
   * deadline-search query.
   */
  private async systemPrompt(mode: RunMode): Promise<string> {
    if (mode === 'execute-action') return this.prompts.system(mode);
    const reply = (await this.config.replyLanguage?.()) ?? DEFAULT_REPLY_LANGUAGE;
    const replyLanguage = replyLanguagePromptValue(reply, mode);
    if (mode === 'scheduled') return this.prompts.render('scheduled.system.md', { replyLanguage });
    const days = (await this.config.deadlineScanDays?.()) ?? DEFAULT_DEADLINE_SCAN_DAYS;
    return this.prompts.render('chat.system.md', {
      deadlineQuery: deadlineScanQuery(days),
      replyLanguage,
    });
  }
}

/** Diagnostics only (pnpm smoke): sees every message and may ADD hooks. */
export interface RunObserver {
  onMessage?: (message: SdkMessage) => void;
  hooks?: Partial<Record<HookEvent, HookCallbackMatcher[]>>;
}

/**
 * Appends an observer's hooks after the app's own. It never removes or
 * replaces anything, so permissions and the sendGuard hook stay as built.
 */
export function observe(options: SdkOptions, observer?: RunObserver): SdkOptions {
  if (!observer?.hooks) return options;
  const hooks = { ...options.hooks };
  for (const [event, matchers] of Object.entries(observer.hooks) as Array<
    [HookEvent, HookCallbackMatcher[]]
  >) {
    hooks[event] = [...(hooks[event] ?? []), ...matchers];
  }
  return { ...options, hooks };
}

const initLogger = new Logger('AgentInit');

/**
 * skills docs, "Confirm skills loaded": call with each message; on the
 * system/init message it warns about missing skills and an MCP server that
 * didn't connect, and logs what the session actually got.
 */
export function checkInit(message: SdkMessage, options: SdkOptions): void {
  if (message.type !== 'system' || message.subtype !== 'init') return;
  const wanted = (options.skills as string[] | undefined) ?? [];
  const missing = wanted.filter((s) => !message.skills.includes(s));
  if (missing.length) initLogger.warn(`skills not loaded: ${missing.join(', ')}`);
  const server = message.mcp_servers.find((m) => m.name === MCP_SERVER_NAME);
  if (server && server.status !== 'connected') {
    initLogger.warn(`mcp server ${MCP_SERVER_NAME} status=${server.status}`);
  }
  const researcher = options.agents?.researcher?.model;
  initLogger.log(
    `init: model=${message.model} (requested ${options.model ?? 'SDK default'})` +
      `${researcher ? ` researcher=${researcher}` : ''} tools=${message.tools.length}` +
      ` skills enabled=[${wanted.join(', ')}] (discovered ${message.skills.length}, incl. bundled; others are denied by skillGuard)`,
  );
}
