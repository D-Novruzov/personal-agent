import { describe, expect, it } from 'vitest';
import { SdkEventMapper } from './events';

describe('SdkEventMapper', () => {
  it('records init, maps a chat turn to SSE events and hides subagent text', () => {
    const m = new SdkEventMapper();
    m.map({
      type: 'system',
      subtype: 'init',
      session_id: 's1',
      tools: ['Skill', 'mcp__agent__get_quote'],
      skills: ['morning-brief'],
      model: 'm',
      mcp_servers: [{ name: 'agent', status: 'connected' }],
    });
    expect(m.init?.skills).toEqual(['morning-brief']);

    const events = [
      {
        type: 'stream_event',
        event: {
          type: 'content_block_start',
          content_block: { type: 'tool_use', id: 't1', name: 'mcp__agent__get_quote' },
        },
      },
      { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1' }] } },
      {
        type: 'stream_event',
        event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Hi' } },
      },
      {
        type: 'stream_event',
        parent_tool_use_id: 'sub',
        event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'hidden' } },
      },
      { type: 'result', subtype: 'success', result: 'Hi', session_id: 's1' },
    ].flatMap((msg) => m.map(msg));

    expect(events).toEqual([
      { type: 'tool', name: 'get_quote', status: 'start' },
      { type: 'tool', name: 'get_quote', status: 'done' },
      { type: 'token', text: 'Hi' },
      { type: 'done', sessionId: 's1' },
    ]);
  });

  it("hides the SDK's StructuredOutput tool and keeps structured_output", () => {
    const m = new SdkEventMapper();
    const events = [
      {
        type: 'stream_event',
        event: {
          type: 'content_block_start',
          content_block: { type: 'tool_use', id: 'so', name: 'StructuredOutput' },
        },
      },
      { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'so' }] } },
      { type: 'result', subtype: 'success', result: '', structured_output: { markdown: '#' } },
    ].flatMap((msg) => m.map(msg));
    expect(events).toEqual([{ type: 'done', sessionId: '' }]);
    expect(m.result?.structuredOutput).toEqual({ markdown: '#' });
  });

  it('an error result becomes an error event', () => {
    const m = new SdkEventMapper();
    expect(m.map({ type: 'result', subtype: 'error_max_budget_usd', errors: ['budget'] })).toEqual([
      { type: 'error', message: 'budget' },
    ]);
    expect(m.result).toMatchObject({ subtype: 'error_max_budget_usd', isError: true });
  });
});
