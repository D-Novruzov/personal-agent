import { describe, expect, it } from 'vitest';
import { briefOutputJsonSchema, briefOutputSchema } from './brief-output';
import { AgentRunError } from './errors';
import { PromptLoader } from './prompts';
import { AgentRunner, factsBlock, type AgentRunnerConfig, type RunRequest } from './runner';
import type { AgentSdk, SdkOptions } from './sdk';
import { FakeActions } from './test-fakes';
import { createToolRegistry, type ToolDeps } from './tools';

type Captured = { prompt: string; options: SdkOptions };

/** Stand-in SDK: records what the runner builds and replays scripted messages. */
function fakeSdk(messages: unknown[] = [], opts: { throwAfter?: boolean } = {}) {
  const calls: Captured[] = [];
  const sdk = {
    tool: (
      name: string,
      _d: string,
      _s: unknown,
      _h: unknown,
      extras?: { annotations?: object },
    ) => ({
      name,
      annotations: extras?.annotations,
    }),
    createSdkMcpServer: (o: {
      name: string;
      version: string;
      tools: Array<{ name: string; annotations?: object }>;
    }) => ({
      type: 'sdk',
      name: o.name,
      version: o.version,
      tools: o.tools.map((t) => t.name),
      annotations: Object.fromEntries(o.tools.map((t) => [t.name, t.annotations])),
    }),
    query: ({ prompt, options }: Captured) => {
      calls.push({ prompt, options });
      return (async function* () {
        for (const m of messages) yield m;
        if (opts.throwAfter) throw new Error('Claude Code process exited with code 1');
      })();
    },
  } as unknown as AgentSdk;
  return { sdk, calls };
}

const ENV = {
  CLAUDE_CODE_OAUTH_TOKEN: 't',
  PATH: '/bin',
  HOME: '/home/node',
  ANTHROPIC_API_KEY: 'k',
};
const SDK_ENV = {
  CLAUDE_CODE_OAUTH_TOKEN: 't',
  PATH: '/bin',
  HOME: '/home/node',
  CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH: '1',
  CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS: '3',
};
const prompts = new PromptLoader();

function runner(sdk: AgentSdk, config: Partial<AgentRunnerConfig> = {}) {
  return new AgentRunner(
    createToolRegistry({} as ToolDeps),
    new FakeActions(),
    { env: ENV, agentHome: '/app/agent-home', ...config },
    prompts,
    async () => sdk,
  );
}

/** Serialisable projection of the options (functions and live instances removed). */
function snapshot(o: SdkOptions) {
  const mcp = o.mcpServers!.agent as unknown as { name: string; version: string; tools: string[] };
  return {
    cwd: o.cwd,
    settingSources: o.settingSources,
    permissionMode: o.permissionMode,
    tools: o.tools,
    allowedTools: o.allowedTools,
    disallowedTools: o.disallowedTools,
    skills: o.skills,
    maxTurns: o.maxTurns,
    maxBudgetUsd: o.maxBudgetUsd,
    persistSession: o.persistSession,
    includePartialMessages: o.includePartialMessages,
    resume: o.resume,
    model: o.model,
    env: o.env,
    outputFormat: o.outputFormat,
    mcp: { name: mcp.name, version: mcp.version, tools: mcp.tools },
    agents: o.agents
      ? Object.fromEntries(
          Object.entries(o.agents).map(([k, a]) => [
            k,
            { tools: a.tools, model: a.model, maxTurns: a.maxTurns },
          ]),
        )
      : undefined,
    hooks: Object.fromEntries(
      Object.entries(o.hooks!).map(([event, matchers]) => [
        event,
        matchers!.map((m) => ({
          matcher: m.matcher,
          onFailure: m.onFailure,
          callbacks: m.hooks.length,
        })),
      ]),
    ),
  };
}

const READ = ['search_emails', 'get_email', 'get_quote', 'get_company_news', 'get_earnings'];
const WRITE = [
  'add_deadline',
  'update_watchlist',
  'remember',
  'recall',
  'save_brief',
  'notify_user',
];
const full = (names: string[]) => names.map((n) => `mcp__agent__${n}`);
const HOOKS = {
  PreToolUse: [{ matcher: 'mcp__agent__send_email', onFailure: 'block', callbacks: 1 }],
  PostToolUse: [
    { matcher: '^mcp__agent__', onFailure: undefined, callbacks: 1 },
    { matcher: 'mcp__agent__send_email', onFailure: undefined, callbacks: 1 },
  ],
  PostToolUseFailure: [{ matcher: 'mcp__agent__send_email', onFailure: undefined, callbacks: 1 }],
};
const RESEARCHER = {
  researcher: {
    tools: [...full(READ), 'WebSearch', 'WebFetch'],
    model: 'inherit',
    maxTurns: 12,
  },
};
const SKILLS = [
  'morning-brief',
  'inbox-triage',
  'deadline-extraction',
  'email-reply',
  'stock-research',
];

describe('AgentRunner.buildOptions — exact options per run profile', () => {
  const { sdk } = fakeSdk();
  const r = runner(sdk);

  it('chat', () => {
    const o = r.buildOptions(sdk, { mode: 'chat', prompt: 'x', resume: 's1' });
    expect(o.systemPrompt).toBe(prompts.system('chat'));
    expect(snapshot(o)).toEqual({
      cwd: '/app/agent-home',
      settingSources: ['project'],
      permissionMode: 'dontAsk',
      tools: ['Skill', 'Agent', 'WebSearch', 'WebFetch'],
      allowedTools: [
        ...full([...READ, ...WRITE, 'send_email']),
        'Skill',
        'Agent',
        'WebSearch',
        'WebFetch',
      ],
      disallowedTools: ['Agent(fork)'],
      skills: SKILLS,
      maxTurns: 20,
      maxBudgetUsd: 1,
      persistSession: true,
      includePartialMessages: true,
      resume: 's1',
      model: undefined,
      env: SDK_ENV,
      outputFormat: undefined,
      mcp: { name: 'agent', version: '1.0.0', tools: [...READ, ...WRITE, 'send_email'] },
      agents: RESEARCHER,
      hooks: HOOKS,
    });
  });

  it('scheduled', () => {
    const o = r.buildOptions(sdk, {
      mode: 'scheduled',
      prompt: 'x',
      skills: ['morning-brief', 'stock-research'],
    });
    expect(o.systemPrompt).toBe(prompts.system('scheduled'));
    expect(snapshot(o)).toEqual({
      cwd: '/app/agent-home',
      settingSources: ['project'],
      permissionMode: 'dontAsk',
      tools: ['Skill', 'Agent', 'WebSearch', 'WebFetch'],
      allowedTools: [...full([...READ, ...WRITE]), 'Skill', 'Agent', 'WebSearch', 'WebFetch'],
      disallowedTools: ['Agent(fork)', 'mcp__agent__send_email'],
      skills: ['morning-brief', 'stock-research'],
      maxTurns: 40,
      maxBudgetUsd: 2,
      persistSession: false,
      includePartialMessages: false,
      resume: undefined,
      model: undefined,
      env: SDK_ENV,
      outputFormat: undefined,
      mcp: { name: 'agent', version: '1.0.0', tools: [...READ, ...WRITE] },
      agents: RESEARCHER,
      hooks: HOOKS,
    });
  });

  it('execute-action', () => {
    const o = r.buildOptions(sdk, { mode: 'execute-action', prompt: 'x', actionId: 'a1' });
    expect(o.systemPrompt).toBe(prompts.system('execute-action'));
    expect(snapshot(o)).toEqual({
      cwd: '/app/agent-home',
      settingSources: ['project'],
      permissionMode: 'dontAsk',
      tools: [],
      allowedTools: ['mcp__agent__send_email'],
      disallowedTools: ['Agent(fork)'],
      skills: [],
      maxTurns: 3,
      maxBudgetUsd: 0.25,
      persistSession: false,
      includePartialMessages: false,
      resume: undefined,
      model: undefined,
      env: SDK_ENV,
      outputFormat: undefined,
      mcp: { name: 'agent', version: '1.0.0', tools: ['send_email'] },
      agents: undefined,
      hooks: HOOKS,
    });
  });

  it('scheduled without skills drops the Skill tool; a narrowing list never widens', () => {
    const o = r.buildOptions(sdk, {
      mode: 'scheduled',
      prompt: 'x',
      allowedTools: ['mcp__agent__get_quote', 'mcp__agent__send_email'],
    });
    expect(o.tools).toEqual(['Agent', 'WebSearch', 'WebFetch']);
    expect(o.allowedTools).toEqual(['mcp__agent__get_quote', 'Agent', 'WebSearch', 'WebFetch']);
  });

  it('structured output adds outputFormat and allows the StructuredOutput tool', () => {
    const o = r.buildOptions(sdk, {
      mode: 'scheduled',
      prompt: 'x',
      output: { schema: briefOutputJsonSchema, parse: (v) => v },
    });
    expect(o.outputFormat).toEqual({ type: 'json_schema', schema: briefOutputJsonSchema });
    expect(o.allowedTools).toContain('StructuredOutput');
    expect(briefOutputJsonSchema.$schema).toBe('http://json-schema.org/draft-07/schema#');
  });

  it('models are configurable per mode and for the researcher', () => {
    const rr = runner(sdk, { models: { chat: 'sonnet', researcher: 'haiku' } });
    const o = rr.buildOptions(sdk, { mode: 'chat', prompt: 'x' });
    expect(o.model).toBe('sonnet');
    expect(o.agents!.researcher!.model).toBe('haiku');
  });

  it('rejects invalid combinations', () => {
    expect(() => r.buildOptions(sdk, { mode: 'scheduled', prompt: 'x', resume: 's' })).toThrow();
    expect(() => r.buildOptions(sdk, { mode: 'execute-action', prompt: 'x' })).toThrow();
    expect(() =>
      r.buildOptions(sdk, { mode: 'chat', prompt: 'x', skills: ['morning-brief'] }),
    ).toThrow();
  });
});

describe('AgentRunner.run — results as the docs describe', () => {
  const init = {
    type: 'system',
    subtype: 'init',
    session_id: 's1',
    tools: [],
    skills: SKILLS,
    model: 'm',
    mcp_servers: [],
  };

  it('returns the text and session id on success, prepending <facts> for new runs', async () => {
    const { sdk, calls } = fakeSdk([
      init,
      { type: 'result', subtype: 'success', result: 'done', session_id: 's1' },
    ]);
    const r = runner(sdk, { facts: async () => [{ key: 'brief.length', value: 'short' }] });
    await expect(r.run({ mode: 'chat', prompt: 'hi' })).resolves.toEqual({
      sessionId: 's1',
      text: 'done',
      structured: undefined,
    });
    expect(calls[0]!.prompt).toBe('<facts>\n- brief.length: short\n</facts>\n\nhi');
  });

  it('does not repeat facts when resuming a chat', async () => {
    const { sdk, calls } = fakeSdk([
      { type: 'result', subtype: 'success', result: 'ok', session_id: 's1' },
    ]);
    await runner(sdk, { facts: async () => [{ key: 'k', value: 'v' }] }).run({
      mode: 'chat',
      prompt: 'hi',
      resume: 's1',
    });
    expect(calls[0]!.prompt).toBe('hi');
  });

  it.each([
    ['error_max_turns', 'max_turns'],
    ['error_max_budget_usd', 'max_budget'],
    ['error_max_structured_output_retries', 'structured_output'],
    ['error_during_execution', 'execution'],
  ])(
    'maps %s to AgentRunError(%s), even though query() throws afterwards',
    async (subtype, code) => {
      const { sdk } = fakeSdk([{ type: 'result', subtype, errors: ['boom'], session_id: 's1' }], {
        throwAfter: true,
      });
      const events: unknown[] = [];
      const err = await runner(sdk)
        .run({ mode: 'scheduled', prompt: 'x', onEvent: (e) => events.push(e) })
        .catch((e: unknown) => e);
      expect(err).toBeInstanceOf(AgentRunError);
      expect((err as AgentRunError).code).toBe(code);
      expect(events).toEqual([{ type: 'error', message: 'boom' }]);
    },
  );

  it('treats success with is_error as a failure', async () => {
    const { sdk } = fakeSdk([
      { type: 'result', subtype: 'success', is_error: true, result: 'refused' },
    ]);
    await expect(runner(sdk).run({ mode: 'scheduled', prompt: 'x' })).rejects.toMatchObject({
      code: 'execution',
    });
  });

  it('a process failure without a result becomes AgentRunError(sdk)', async () => {
    const { sdk } = fakeSdk([], { throwAfter: true });
    await expect(runner(sdk).run({ mode: 'chat', prompt: 'x' })).rejects.toMatchObject({
      code: 'sdk',
    });
  });

  it('parses structured_output with the zod schema', async () => {
    const brief = {
      markdown: '# Morning brief',
      flagged: [{ topic: 'Markets', item: 'AVGO', reason: '-3.4%' }],
    };
    const { sdk } = fakeSdk([
      { type: 'result', subtype: 'success', result: '', structured_output: brief },
    ]);
    const req: RunRequest<typeof brief> = {
      mode: 'scheduled',
      prompt: 'x',
      output: { schema: briefOutputJsonSchema, parse: (v) => briefOutputSchema.parse(v) },
    };
    await expect(runner(sdk).run(req)).resolves.toMatchObject({ structured: brief });
  });

  it('rejects a structured_output that fails validation, or is missing', async () => {
    const output = {
      schema: briefOutputJsonSchema,
      parse: (v: unknown) => briefOutputSchema.parse(v),
    };
    const bad = fakeSdk([
      { type: 'result', subtype: 'success', result: '', structured_output: { markdown: '' } },
    ]);
    await expect(
      runner(bad.sdk).run({ mode: 'scheduled', prompt: 'x', output }),
    ).rejects.toMatchObject({
      code: 'structured_output',
    });
    const none = fakeSdk([{ type: 'result', subtype: 'success', result: 'text only' }]);
    await expect(
      runner(none.sdk).run({ mode: 'scheduled', prompt: 'x', output }),
    ).rejects.toMatchObject({
      code: 'structured_output',
    });
  });
});

describe('factsBlock', () => {
  it('is empty without facts and capped in size', () => {
    expect(factsBlock([])).toBe('');
    const many = Array.from({ length: 200 }, (_, i) => ({ key: `k${i}`, value: 'x'.repeat(40) }));
    expect(factsBlock(many).length).toBeLessThan(1_700);
  });
});
