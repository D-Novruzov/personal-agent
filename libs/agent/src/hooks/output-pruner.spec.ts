import { describe, expect, it } from 'vitest';
import { OUTPUT_PRUNER_MATCHER, outputPrunerHook, pruneToolResponse } from './output-pruner';

const big = 'x'.repeat(10_000);

describe('outputPruner', () => {
  it('leaves small results alone', () => {
    expect(pruneToolResponse('short', 100)).toBeUndefined();
    expect(pruneToolResponse({ content: [{ type: 'text', text: 'ok' }] }, 100)).toBeUndefined();
  });

  it('truncates oversized strings and says how much was dropped', () => {
    const out = pruneToolResponse(big, 1000) as string;
    expect(out.length).toBeLessThan(1100);
    expect(out).toMatch(/truncated 9000 chars/);
  });

  it('prunes MCP results block by block, keeping the shape', () => {
    const out = pruneToolResponse(
      {
        content: [
          { type: 'text', text: big },
          { type: 'text', text: big },
        ],
        isError: false,
      },
      2000,
    ) as { content: Array<{ type: string; text: string }>; isError: boolean };
    expect(out.isError).toBe(false);
    expect(out.content).toHaveLength(2);
    for (const block of out.content) expect(block.text.length).toBeLessThan(1100);
  });

  it('replaces oversized structuredContent with a truncated text copy', () => {
    const rows = Array.from({ length: 500 }, (_, i) => ({ id: `m${i}`, subject: 'x'.repeat(20) }));
    const out = pruneToolResponse(
      { content: [{ type: 'text', text: 'json' }], structuredContent: { messages: rows } },
      1000,
    ) as { content: Array<{ text: string }>; structuredContent?: unknown };
    expect(out.structuredContent).toBeUndefined();
    expect(out.content[0]!.text).toMatch(/truncated/);
    expect(pruneToolResponse({ content: [], structuredContent: { ok: 1 } }, 1000)).toBeUndefined();
  });

  it('only matches our MCP tools', () => {
    expect(new RegExp(OUTPUT_PRUNER_MATCHER).test('mcp__agent__search_emails')).toBe(true);
    expect(new RegExp(OUTPUT_PRUNER_MATCHER).test('WebFetch')).toBe(false);
  });

  it('truncates arbitrary oversized JSON', () => {
    const out = pruneToolResponse({ rows: Array.from({ length: 2000 }, (_, i) => ({ i })) }, 500);
    expect(typeof out).toBe('string');
    expect((out as string).length).toBeLessThan(600);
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
