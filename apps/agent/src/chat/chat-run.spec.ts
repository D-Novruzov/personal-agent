import { describe, expect, it } from 'vitest';
import { chatPrompt } from './chat-prompt';
import type { SdkMessage } from '@agent/agent';
import { RESET_NOTE, streamChatTurn, type StartRun } from './chat-run';
import type { ChatEvent } from './sse-events';

const init = (sid: string) =>
  ({ type: 'system', subtype: 'init', session_id: sid }) as unknown as SdkMessage;
const token = (text: string) =>
  ({
    type: 'stream_event',
    parent_tool_use_id: null,
    event: { type: 'content_block_delta', delta: { type: 'text_delta', text } },
  }) as unknown as SdkMessage;
const success = (sid: string) =>
  ({
    type: 'result',
    subtype: 'success',
    is_error: false,
    result: 'ok',
    session_id: sid,
  }) as unknown as SdkMessage;
const errorResult = (msg: string) =>
  ({
    type: 'result',
    subtype: 'error_during_execution',
    errors: [msg],
    session_id: 'x',
  }) as unknown as SdkMessage;

/** Fake SDK: a resumed run for an unknown session fails; a fresh one answers. */
function fakeSdk(known: string[] = []) {
  const calls: Array<string | undefined> = [];
  const start: StartRun = async function* (resume) {
    calls.push(resume);
    if (resume && !known.includes(resume)) {
      throw new Error(`No conversation found with session ID: ${resume}`);
    }
    const sid = resume ?? 'new-session';
    yield init(sid);
    yield token('Hello');
    yield success(sid);
  };
  return { start, calls };
}

async function run(start: StartRun, sessionId?: string) {
  const events: ChatEvent[] = [];
  await streamChatTurn(start, sessionId, (e) => events.push(e));
  return events;
}

describe('streamChatTurn', () => {
  it('resumes a known session', async () => {
    const sdk = fakeSdk(['s1']);
    expect(await run(sdk.start, 's1')).toEqual([
      { type: 'token', text: 'Hello' },
      { type: 'done', sessionId: 's1' },
    ]);
    expect(sdk.calls).toEqual(['s1']);
  });

  it('falls back to a fresh session when the sessionId cannot be resumed', async () => {
    const sdk = fakeSdk();
    expect(await run(sdk.start, 'gone')).toEqual([
      { type: 'reset', message: RESET_NOTE },
      { type: 'token', text: 'Hello' },
      { type: 'done', sessionId: 'new-session' },
    ]);
    expect(sdk.calls).toEqual(['gone', undefined]);
  });

  it('also falls back when the resume fails with an error result before init', async () => {
    const calls: Array<string | undefined> = [];
    const start: StartRun = async function* (resume) {
      calls.push(resume);
      if (resume) {
        yield errorResult('No conversation found');
        throw new Error('exit 1');
      }
      yield init('fresh');
      yield success('fresh');
    };
    expect(await run(start, 'gone')).toEqual([
      { type: 'reset', message: RESET_NOTE },
      { type: 'done', sessionId: 'fresh' },
    ]);
    expect(calls).toEqual(['gone', undefined]);
  });

  it('does not retry a failure after the resumed session started', async () => {
    const calls: Array<string | undefined> = [];
    const start: StartRun = async function* (resume) {
      calls.push(resume);
      yield init('s1');
      yield token('partial');
      yield errorResult('budget');
    };
    expect(await run(start, 's1')).toEqual([
      { type: 'token', text: 'partial' },
      { type: 'error', message: 'budget' },
    ]);
    expect(calls).toEqual(['s1']);
  });

  it('a new chat without sessionId never sends reset', async () => {
    const sdk = fakeSdk();
    const events = await run(sdk.start);
    expect(events.map((e) => e.type)).toEqual(['token', 'done']);
  });
});

describe('chatPrompt: dictated messages carry their language', () => {
  const settings = { replyLanguage: 'auto' as const, voiceLanguage: 'ka-GE' as const };

  it('a typed message is sent as is', () => {
    expect(chatPrompt({ message: 'hi', voiceMode: false }, settings)).toBe('hi');
  });

  it('a dictated Georgian message gets the Georgian voice note', () => {
    const p = chatPrompt(
      { message: 'რა ხდება ბაზარზე?', voiceMode: true, voiceLanguage: 'ka-GE' },
      settings,
    );
    expect(p).toBe(
      '[voice input, dictated in Georgian (ka-GE); speech recognition may contain mistakes, interpret them sensibly; answer in 1–3 short sentences in Georgian, no Markdown]\n\nრა ხდება ბაზარზე?',
    );
  });

  it('uses the voiceLanguage setting when the client sent none, and a fixed reply language', () => {
    const p = chatPrompt(
      { message: 'hello', voiceMode: true },
      { replyLanguage: 'en', voiceLanguage: 'ka-GE' },
    );
    expect(p).toMatch(/^\[voice input, dictated in Georgian \(ka-GE\);.*in English, no Markdown\]/);
  });
});
