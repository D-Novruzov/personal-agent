import { describe, expect, it } from 'vitest';
import { OUTPUT_PRUNER_MATCHER, outputPrunerHook, pruneToolResponse } from './output-pruner';

const big = 'x'.repeat(10_000);

describe('outputPruner', () => {
  it('leaves small results alone', () => {
    expect(pruneToolResponse('short', 100)).toBeUndefined();
  });

  it('truncates oversized strings (the shape MCP tool results arrive in) and says how much was dropped', () => {
    const out = pruneToolResponse(big, 1000)!;
    expect(out.length).toBeLessThan(1100);
    expect(out).toMatch(/truncated 9000 chars/);
  });

  it('only matches our MCP tools', () => {
    expect(new RegExp(OUTPUT_PRUNER_MATCHER).test('mcp__agent__search_emails')).toBe(true);
    expect(new RegExp(OUTPUT_PRUNER_MATCHER).test('WebFetch')).toBe(false);
  });

  it('serialises and truncates any non-string response as a safety net', () => {
    const out = pruneToolResponse({ rows: Array.from({ length: 2000 }, (_, i) => ({ i })) }, 500);
    expect(out!.length).toBeLessThan(600);
    expect(pruneToolResponse({ ok: 1 }, 500)).toBeUndefined();
  });

  it('as a PostToolUse hook, replaces the output via hookSpecificOutput.updatedToolOutput, only when needed', async () => {
    const hook = outputPrunerHook(1000);
    const run = (tool_response: unknown) =>
      hook(
        {
          hook_event_name: 'PostToolUse',
          tool_name: 'mcp__agent__search_emails',
          tool_input: {},
          tool_response,
          tool_use_id: 't',
          session_id: 's',
          transcript_path: '',
          cwd: '',
        },
        't',
        { signal: new AbortController().signal },
      );
    expect(await run('fine')).toEqual({});
    const pruned = (await run(big)) as { hookSpecificOutput: { updatedToolOutput: string } };
    expect(pruned.hookSpecificOutput.updatedToolOutput).toMatch(/truncated/);
  });
});
