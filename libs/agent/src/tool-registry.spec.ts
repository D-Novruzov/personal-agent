import { describe, expect, it } from 'vitest';
import { RUN_PROFILES } from './run-profiles';
import { MCP, TOOL, mcpName, shortName } from './tool-names';
import { annotationsOf, ToolRegistry } from './tool-registry';
import { createToolRegistry, type ToolDeps } from './tools';

// Handlers are never invoked here — only registration metadata matters.
const registry = createToolRegistry({} as ToolDeps);
const names = (mode: Parameters<ToolRegistry['forMode']>[0], only?: string[]) =>
  registry
    .forMode(mode, only)
    .map((t) => t.name)
    .sort();

const READ = [
  'get_company_news',
  'get_earnings',
  'get_email',
  'get_quote',
  'get_quotes',
  'search_emails',
];
const WRITE = [
  'add_deadline',
  'notify_user',
  'recall',
  'remember',
  'save_brief',
  'update_watchlist',
];

describe('tool names', () => {
  it('every registered tool is in TOOL, and full names are mcp__agent__<tool>', () => {
    expect(
      registry
        .list()
        .map((t) => t.name)
        .sort(),
    ).toEqual(Object.values(TOOL).sort());
    expect(mcpName(TOOL.SEND_EMAIL)).toBe('mcp__agent__send_email');
    expect(Object.values(MCP).every((n) => n.startsWith('mcp__agent__'))).toBe(true);
    expect(shortName(MCP.GET_QUOTE)).toBe('get_quote');
    expect(shortName('WebSearch')).toBe('WebSearch');
  });

  it('descriptions read like prompts and every field is described', () => {
    for (const t of registry.list()) {
      expect(t.description).toMatch(/Use it/);
      expect(t.description).toMatch(/Do NOT/);
      expect(t.description).toMatch(/Returns/);
      for (const [field, schema] of Object.entries(t.inputShape)) {
        expect((schema as { description?: string }).description, `${t.name}.${field}`).toBeTruthy();
      }
    }
  });
});

describe('tool annotations', () => {
  const ann = (name: string) => annotationsOf(registry.get(name as never)!);

  it('read tools are read-only', () => {
    for (const n of READ)
      expect(ann(n)).toMatchObject({ readOnlyHint: true, destructiveHint: false });
  });

  it('write-reversible tools are not read-only and not destructive (recall never writes)', () => {
    for (const n of WRITE.filter((n) => n !== 'recall')) {
      expect(ann(n)).toMatchObject({ readOnlyHint: false, destructiveHint: false });
    }
    expect(ann('recall')).toMatchObject({ readOnlyHint: true, destructiveHint: false });
  });

  it('idempotentHint only where repeating changes nothing', () => {
    expect(ann('remember').idempotentHint).toBe(true);
    expect(ann('update_watchlist').idempotentHint).toBe(true);
    expect(ann('save_brief').idempotentHint).toBe(true);
    expect(ann('notify_user').idempotentHint).toBe(false);
    expect(ann('add_deadline').idempotentHint).toBe(false);
  });

  it('send_email is destructive', () => {
    expect(ann('send_email')).toMatchObject({ readOnlyHint: false, destructiveHint: true });
  });
});

describe('ToolRegistry run profiles', () => {
  it('registers every tool with the right autonomy level', () => {
    const by = (level: string) =>
      registry
        .list()
        .filter((t) => t.autonomy === level)
        .map((t) => t.name)
        .sort();
    expect(by('read')).toEqual(READ);
    expect(by('write-reversible')).toEqual(WRITE);
    expect(by('gated')).toEqual(['send_email']);
  });

  it('chat = read + write-reversible + send_email', () => {
    expect(names('chat')).toEqual([...READ, ...WRITE, 'send_email'].sort());
  });

  it('scheduled = read + write-reversible, never send_email', () => {
    expect(names('scheduled')).toEqual([...READ, ...WRITE].sort());
  });

  it('execute-action = send_email only', () => {
    expect(names('execute-action')).toEqual(['send_email']);
    expect(registry.allowedToolNames('execute-action')).toEqual([MCP.SEND_EMAIL]);
  });

  it('a narrowing list (full names) can restrict but never widen a profile', () => {
    expect(names('scheduled', [MCP.GET_QUOTE, MCP.SEND_EMAIL])).toEqual(['get_quote']);
    expect(names('execute-action', [MCP.GET_QUOTE, MCP.SEND_EMAIL])).toEqual(['send_email']);
  });

  it('rejects duplicate registrations', () => {
    const r = new ToolRegistry();
    const def = registry.get(TOOL.GET_QUOTE)!;
    r.register(def);
    expect(() => r.register(def)).toThrowError(/already registered/);
  });

  it('profiles cover every mode', () => {
    expect(Object.keys(RUN_PROFILES).sort()).toEqual(['chat', 'execute-action', 'scheduled']);
  });
});
