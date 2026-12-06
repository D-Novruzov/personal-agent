import { describe, expect, it } from 'vitest';
import type { SdkMessage } from '@agent/agent';
import { SseEventMapper } from './sse-events';

const msgs = (xs: unknown[]) => xs as SdkMessage[];

describe('SseEventMapper', () => {
  it('maps a chat turn to SSE events and hides subagent traffic', () => {
    const m = new SseEventMapper();
    const events = msgs([
      { type: 'system', subtype: 'init', session_id: 's1' },
      {
        type: 'stream_event',
        parent_tool_use_id: null,
        event: {
          type: 'content_block_start',
          content_block: { type: 'tool_use', id: 't1', name: 'mcp__agent__get_quote' },
        },
      },
      {
        type: 'user',
        parent_tool_use_id: null,
        message: { content: [{ type: 'tool_result', tool_use_id: 't1' }] },
      },
      {
        type: 'stream_event',
        parent_tool_use_id: null,
        event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Hi' } },
      },
      {
        type: 'stream_event',
        parent_tool_use_id: 'sub',
        event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'hidden' } },
      },
      { type: 'result', subtype: 'success', is_error: false, result: 'Hi', session_id: 's1' },
    ]).flatMap((msg) => m.map(msg));

    expect(events).toEqual([
      { type: 'tool', name: 'get_quote', status: 'start' },
      { type: 'tool', name: 'get_quote', status: 'done' },
      { type: 'token', text: 'Hi' },
      { type: 'done', sessionId: 's1' },
    ]);
    expect(m.ended).toBe(true);
  });

  it('an error result becomes an error event', () => {
    const m = new SseEventMapper();
    const [msg] = msgs([
      { type: 'result', subtype: 'error_max_budget_usd', errors: ['budget'], session_id: 's1' },
    ]);
    expect(m.map(msg!)).toEqual([{ type: 'error', message: 'budget' }]);
  });

  it('success with is_error is an error too', () => {
    const m = new SseEventMapper();
    const [msg] = msgs([
      { type: 'result', subtype: 'success', is_error: true, result: 'refused', session_id: 's1' },
    ]);
    expect(m.map(msg!)).toEqual([{ type: 'error', message: 'refused' }]);
  });
});
