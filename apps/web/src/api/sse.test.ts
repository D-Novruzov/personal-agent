import { describe, expect, it } from 'vitest';
import { SSEDecoder, toChatEvent } from './sse';

describe('SSE parsing', () => {
  it('parses token, tool, done frames', () => {
    const decoder = new SSEDecoder();
    const stream =
      'event: token\ndata: {"text":"Hello"}\n\n' +
      'event: tool\ndata: {"name":"search_email","status":"start"}\n\n' +
      'event: done\ndata: {"sessionId":"s1"}\n\n';
    const events = decoder.feed(stream).map(toChatEvent);

    expect(events.map((e) => e.type)).toEqual(['token', 'tool', 'done']);
    expect(events[0]).toEqual({ type: 'token', data: { text: 'Hello' } });
    expect(events[2]).toEqual({ type: 'done', data: { sessionId: 's1' } });
  });

  it('parses an error event', () => {
    const decoder = new SSEDecoder();
    const [frame] = decoder.feed('event: error\ndata: {"message":"boom"}\n\n');
    expect(toChatEvent(frame!)).toEqual({ type: 'error', data: { message: 'boom' } });
  });

  it('handles frames split across chunk boundaries', () => {
    const decoder = new SSEDecoder();
    expect(decoder.feed('event: token\ndata: {"te')).toHaveLength(0);
    const frames = decoder.feed('xt":"hi"}\n\n');
    expect(frames).toHaveLength(1);
    expect(toChatEvent(frames[0]!)).toEqual({ type: 'token', data: { text: 'hi' } });
  });

  it('maps unknown event names and bad payloads to an error event', () => {
    expect(toChatEvent({ event: 'mystery', data: '{}' }).type).toBe('error');
    expect(toChatEvent({ event: 'token', data: '{"text":123}' }).type).toBe('error');
    expect(toChatEvent({ event: 'token', data: 'not json' }).type).toBe('error');
  });
});
