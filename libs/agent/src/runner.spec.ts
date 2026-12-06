import { describe, expect, it } from 'vitest';
import { AgentRunner } from './runner';
import type { AgentSdk } from './sdk';
import { FakeActions } from './test-fakes';
import { createToolRegistry, type ToolDeps } from './tools';

// Minimal stand-in for the SDK: records what the runner builds.
const fakeSdk = {
  tool: (name: string) => ({ name }),
  createSdkMcpServer: (o: { name: string; tools: Array<{ name: string }> }) => ({
    type: 'sdk',
    name: o.name,
    tools: o.tools.map((t) => t.name),
  }),
} as unknown as AgentSdk;

const runner = new AgentRunner(createToolRegistry({} as ToolDeps), new FakeActions(), {
  env: { CLAUDE_CODE_OAUTH_TOKEN: 't', PATH: '/bin', HOME: '/home/node', ANTHROPIC_API_KEY: 'k' },
});

describe('AgentRunner.buildOptions', () => {
  it('execute-action: only send_email, no built-ins, no skills/subagents, not persisted', () => {
    const o = runner.buildOptions(fakeSdk, { mode: 'execute-action', prompt: 'x', actionId: 'a1' });
    expect(o.allowedTools).toEqual(['mcp__personal__send_email']);
    expect(o.tools).toEqual([]);
    expect(o.agents).toBeUndefined();
    expect(o.persistSession).toBe(false);
    expect((o.mcpServers!.personal as unknown as { tools: string[] }).tools).toEqual([
      'send_email',
    ]);
  });

  it('scheduled: no send_email anywhere, skills via the plugin, researcher subagent', () => {
    const o = runner.buildOptions(fakeSdk, {
      mode: 'scheduled',
      prompt: 'x',
      skill: ['morning-brief'],
    });
    expect(o.allowedTools).not.toContain('mcp__personal__send_email');
    expect(o.skills).toEqual(['personal-agent:morning-brief']);
    expect(Object.keys(o.agents!)).toEqual(['researcher']);
  });

  it('chat: resumable session; isolated settings; SDK env has no API key', () => {
    const o = runner.buildOptions(fakeSdk, { mode: 'chat', prompt: 'x', resume: 's1' });
    expect(o.resume).toBe('s1');
    expect(o.persistSession).toBe(true);
    expect(o.settingSources).toEqual([]);
    expect(o.permissionMode).toBe('dontAsk');
    expect(o.env).toEqual({ CLAUDE_CODE_OAUTH_TOKEN: 't', PATH: '/bin', HOME: '/home/node' });
  });

  it('rejects resume outside chat and execute-action without an action', () => {
    expect(() =>
      runner.buildOptions(fakeSdk, { mode: 'scheduled', prompt: 'x', resume: 's' }),
    ).toThrow();
    expect(() => runner.buildOptions(fakeSdk, { mode: 'execute-action', prompt: 'x' })).toThrow();
  });
});
