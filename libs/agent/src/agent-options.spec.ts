import { describe, expect, it } from 'vitest';
import {
  AgentOptions,
  checkInit,
  factsBlock,
  observe,
  type AgentOptionsConfig,
} from './agent-options';
import { briefOutputJsonSchema } from './brief-output';
import { ALL_SKILLS as SKILLS } from './run-profiles';
import { PromptLoader } from './prompts';
import type { AgentSdk, SdkMessage, SdkOptions } from './sdk';
import { FakeActions } from './test-fakes';
import { createToolRegistry, type ToolDeps } from './tools';

/** Stand-in SDK: only what building options touches (tool + createSdkMcpServer). */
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
  }),
} as unknown as AgentSdk;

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
const CHAT_PROMPT = prompts.render('chat.system.md', {
  deadlineQuery: 'in:inbox -from:me newer_than:15d',
  replyLanguage: 'auto',
});
const SCHEDULED_PROMPT = prompts.render('scheduled.system.md', { replyLanguage: 'English' });

function agentOptions(config: Partial<AgentOptionsConfig> = {}) {
  return new AgentOptions(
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

const READ = [
  'search_emails',
  'get_email',
  'get_quote',
  'get_quotes',
  'get_company_news',
  'get_earnings',
];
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
  PreToolUse: [
    { matcher: '^Skill$', onFailure: 'block', callbacks: 1 },
    { matcher: 'mcp__agent__send_email', onFailure: 'block', callbacks: 1 },
  ],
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
const SKILLS_CHAT = [
  'morning-brief',
  'inbox-triage',
  'deadline-extraction',
  'email-reply',
  'stock-research',
];

describe('AgentOptions.build — exact options per run profile', () => {
  const r = agentOptions();

  it('chat', async () => {
    const o = await r.build('chat', { resume: 's1' });
    expect(o.systemPrompt).toBe(CHAT_PROMPT);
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
      skills: SKILLS_CHAT,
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

  it('scheduled', async () => {
    const o = await r.build('scheduled', {
      skills: ['morning-brief', 'stock-research'],
    });
    expect(o.systemPrompt).toBe(SCHEDULED_PROMPT);
    expect(snapshot(o)).toEqual({
      cwd: '/app/agent-home',
      settingSources: ['project'],
      permissionMode: 'dontAsk',
      tools: ['Skill', 'Agent', 'WebSearch', 'WebFetch'],
      allowedTools: [...full([...READ, ...WRITE]), 'Skill', 'Agent', 'WebSearch', 'WebFetch'],
      disallowedTools: ['Agent(fork)', 'mcp__agent__send_email', 'mcp__agent__notify_user'],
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

  it('execute-action', async () => {
    const o = await r.build('execute-action', { actionId: 'a1' });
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

  it('scheduled without skills drops the Skill tool; a narrowing list never widens', async () => {
    const o = await r.build('scheduled', {
      allowedTools: ['mcp__agent__get_quote', 'mcp__agent__send_email'],
    });
    expect(o.tools).toEqual(['Agent', 'WebSearch', 'WebFetch']);
    expect(o.allowedTools).toEqual(['mcp__agent__get_quote', 'Agent', 'WebSearch', 'WebFetch']);
  });

  it('structured output adds outputFormat and allows the StructuredOutput tool', async () => {
    const o = await r.build('scheduled', {
      outputSchema: briefOutputJsonSchema,
    });
    expect(o.outputFormat).toEqual({ type: 'json_schema', schema: briefOutputJsonSchema });
    expect(o.allowedTools).toContain('StructuredOutput');
    expect(briefOutputJsonSchema.$schema).toBe('http://json-schema.org/draft-07/schema#');
  });

  it('models are configurable per mode and for the researcher', async () => {
    const o = await agentOptions({ models: { chat: 'sonnet', researcher: 'haiku' } }).build('chat');
    expect(o.model).toBe('sonnet');
    expect(o.agents!.researcher!.model).toBe('haiku');
  });

  it('rejects invalid combinations', async () => {
    await expect(r.build('scheduled', { resume: 's' })).rejects.toThrow();
    await expect(r.build('execute-action')).rejects.toThrow();
    await expect(r.build('chat', { skills: ['morning-brief'] })).rejects.toThrow();
  });

  it('appends remembered facts to the system prompt (not for execute-action)', async () => {
    const withFacts = agentOptions({
      facts: async () => [{ key: 'brief.length', value: 'short' }],
    });
    const chat = await withFacts.build('chat');
    expect(chat.systemPrompt).toBe(
      `${CHAT_PROMPT}\n\n<facts>\n- brief.length: short\n</facts>`,
    );
    const exec = await withFacts.build('execute-action', { actionId: 'a1' });
    expect(exec.systemPrompt).toBe(prompts.system('execute-action'));
  });
});

describe('chat deadline-search window', () => {
  it('defaults to 15 days of inbox mail, read or unread', async () => {
    const o = await agentOptions().build('chat');
    expect(o.systemPrompt).toContain('`in:inbox -from:me newer_than:15d`');
    expect(o.systemPrompt).not.toContain('{{deadlineQuery}}');
  });

  it('uses Settings.deadlineScanDays', async () => {
    const o = await agentOptions({ deadlineScanDays: async () => 21 }).build('chat');
    expect(o.systemPrompt).toContain('`in:inbox -from:me newer_than:21d`');
  });
});

describe('skills are always an explicit list', () => {
  const r = agentOptions();
  const BUNDLED = ['code-review', 'simplify', 'debug', 'verify', 'update-config'];

  it.each([
    ['chat', {}],
    ['scheduled', {}],
    ['scheduled', { skills: ['morning-brief', 'stock-research'] as const }],
    ['execute-action', { actionId: 'a1' }],
  ] as const)('%s %o: an array of our own skills, never undefined ("all")', async (mode, req) => {
    const o = await r.build(mode, req as never);
    expect(Array.isArray(o.skills)).toBe(true);
    for (const s of o.skills!) expect(SKILLS).toContain(s);
    for (const b of BUNDLED) expect(o.skills).not.toContain(b);
    expect(o.agents?.researcher?.skills ?? []).toEqual([]);
  });

  it('scheduled runs cannot request a skill outside the scheduled list', async () => {
    const o = await r.build('scheduled', { skills: ['email-reply', 'morning-brief'] });
    expect(o.skills).toEqual(['morning-brief']);
  });

  it('the Skill tool is guarded: bundled or other-mode skills are denied', async () => {
    const o = await r.build('scheduled', { skills: ['morning-brief'] });
    const guard = o.hooks!.PreToolUse!.find((m) => m.matcher === '^Skill$')!.hooks[0]!;
    const call = (skill: string) =>
      guard(
        { hook_event_name: 'PreToolUse', tool_name: 'Skill', tool_input: { skill } } as never,
        't',
        { signal: new AbortController().signal },
      );
    expect(await call('morning-brief')).toEqual({});
    for (const s of ['code-review', 'email-reply', 'stock-research']) {
      expect(await call(s)).toMatchObject({
        hookSpecificOutput: { permissionDecision: 'deny' },
      });
    }
  });
});

describe('observe', () => {
  it('appends observer hooks and never removes the app hooks (sendGuard stays)', async () => {
    const o = await agentOptions().build('chat');
    const extra = { matcher: '^mcp__agent__', hooks: [async () => ({})] };
    const observed = observe(o, { hooks: { PostToolUse: [extra], PreToolUse: [extra] } });
    expect(observed.hooks!.PreToolUse!.slice(0, 2)).toEqual(o.hooks!.PreToolUse);
    expect(observed.hooks!.PreToolUse).toHaveLength(3);
    expect(observed.hooks!.PostToolUse).toHaveLength(o.hooks!.PostToolUse!.length + 1);
    expect(observed.permissionMode).toBe('dontAsk');
    expect(observe(o)).toBe(o);
  });
});

describe('checkInit', () => {
  it('ignores everything except system/init and never throws', () => {
    const init = {
      type: 'system',
      subtype: 'init',
      skills: ['morning-brief'],
      tools: [],
      model: 'm',
      mcp_servers: [{ name: 'agent', status: 'failed' }],
    } as unknown as SdkMessage;
    expect(() => checkInit(init, { skills: ['morning-brief', 'stock-research'] })).not.toThrow();
    expect(() => checkInit({ type: 'user' } as SdkMessage, {})).not.toThrow();
  });
});

describe('factsBlock', () => {
  it('is empty without facts and capped in size', async () => {
    expect(factsBlock([])).toBe('');
    const many = Array.from({ length: 200 }, (_, i) => ({ key: `k${i}`, value: 'x'.repeat(40) }));
    expect(factsBlock(many).length).toBeLessThan(1_700);
  });
});

describe('reply language (Settings.replyLanguage)', () => {
  it('chat: "auto" by default; the setting names a fixed language', async () => {
    expect((await agentOptions().build('chat')).systemPrompt).toContain(
      'Reply language setting: auto.',
    );
    const ka = await agentOptions({ replyLanguage: async () => 'ka' }).build('chat');
    expect(ka.systemPrompt).toContain('Reply language setting: Georgian.');
    expect(ka.systemPrompt).not.toContain('{{replyLanguage}}');
  });

  it('scheduled runs write English for "auto", Georgian for "ka"', async () => {
    const auto = await agentOptions().build('scheduled', { skills: ['morning-brief'] });
    expect(auto.systemPrompt).toContain('in English.');
    const ka = await agentOptions({ replyLanguage: async () => 'ka' }).build('scheduled', {
      skills: ['morning-brief'],
    });
    expect(ka.systemPrompt).toContain('in Georgian.');
  });
});
