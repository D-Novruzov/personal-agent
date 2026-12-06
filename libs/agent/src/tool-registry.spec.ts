import { describe, expect, it } from 'vitest';
import { RUN_PROFILES } from './run-profiles';
import { qualify, ToolRegistry } from './tool-registry';
import { createToolRegistry, type ToolDeps } from './tools';

// Handlers are never invoked here — only registration metadata matters.
const registry = createToolRegistry({} as ToolDeps);
const names = (mode: Parameters<ToolRegistry['forMode']>[0], only?: string[]) =>
  registry
    .forMode(mode, only)
    .map((t) => t.name)
    .sort();

const READ = ['get_company_news', 'get_earnings', 'get_email', 'get_quote', 'search_emails'];
const WRITE = [
  'add_deadline',
  'notify_user',
  'recall',
  'remember',
  'save_brief',
  'update_watchlist',
];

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
    expect(names('scheduled')).not.toContain('send_email');
  });

  it('execute-action = send_email only', () => {
    expect(names('execute-action')).toEqual(['send_email']);
  });

  it('a narrowing list can restrict but never widen a profile', () => {
    expect(names('scheduled', ['get_quote', 'send_email'])).toEqual(['get_quote']);
    expect(names('execute-action', ['get_quote', 'send_email'])).toEqual(['send_email']);
  });

  it('exposes qualified MCP names for allowedTools', () => {
    expect(registry.allowedToolNames('execute-action')).toEqual([qualify('send_email')]);
    expect(qualify('send_email')).toBe('mcp__personal__send_email');
  });

  it('rejects duplicate registrations', () => {
    const r = new ToolRegistry();
    const def = registry.get('get_quote')!;
    r.register(def);
    expect(() => r.register(def)).toThrowError(/already registered/);
  });

  it('profiles cover every mode', () => {
    expect(Object.keys(RUN_PROFILES).sort()).toEqual(['chat', 'execute-action', 'scheduled']);
  });
});
