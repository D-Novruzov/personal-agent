import type { SdkMessage } from '@agent/agent';
import { SseEventMapper, type ChatEvent } from './sse-events';

export const RESET_NOTE = 'Earlier context was reset; continuing in a new session';

/** Starts one SDK run; `resume` is the session to continue, if any. */
export type StartRun = (resume: string | undefined) => AsyncIterable<SdkMessage>;

/**
 * Streams one chat turn as SSE events.
 *
 * If the client sent a sessionId the SDK cannot resume (e.g. the container
 * restarted and the transcript is gone), the resumed run fails before it
 * produces anything for the user. In that case nothing from it is forwarded:
 * a `reset` event is sent and the turn runs again in a fresh session.
 * A failure after the session started (or after output reached the client)
 * is reported as a normal `error` event.
 */
export async function streamChatTurn(
  start: StartRun,
  sessionId: string | undefined,
  send: (e: ChatEvent) => void,
  onFailure: (message: string) => void = () => {},
): Promise<void> {
  if (sessionId) {
    const resumed = await attempt(start, sessionId, send, true);
    if (resumed.ok) return;
    if (!resumed.forwarded && resumeFailed(resumed)) {
      onFailure(`resume of ${sessionId} failed (${resumed.error}); starting a new session`);
      send({ type: 'reset', message: RESET_NOTE });
    } else {
      finish(resumed, send, onFailure);
      return;
    }
  }
  finish(await attempt(start, undefined, send, false), send, onFailure);
}

interface Attempt {
  ok: boolean;
  /** Something reached the client. */
  forwarded: boolean;
  /** The SDK reported an initialized session (system/init). */
  started: boolean;
  /** Error events held back while nothing had been forwarded. */
  held: ChatEvent[];
  ended: boolean;
  error?: string;
}

async function attempt(
  start: StartRun,
  resume: string | undefined,
  send: (e: ChatEvent) => void,
  holdErrors: boolean,
): Promise<Attempt> {
  const sse = new SseEventMapper();
  const a: Attempt = { ok: false, forwarded: false, started: false, held: [], ended: false };
  try {
    for await (const msg of start(resume)) {
      if (msg.type === 'system' && (msg as { subtype?: string }).subtype === 'init')
        a.started = true;
      for (const event of sse.map(msg)) {
        if (event.type === 'error') {
          a.error ??= event.message;
          if (holdErrors && !a.forwarded) {
            a.held.push(event);
            continue;
          }
        }
        if (event.type !== 'error') a.forwarded = true;
        send(event);
        if (event.type === 'done') a.ok = true;
      }
    }
  } catch (err) {
    a.error ??= err instanceof Error ? err.message : String(err);
  }
  a.ended = sse.ended;
  if (!a.ok) a.error ??= 'run ended without a result';
  return a;
}

/** True when the failure looks like "this session cannot be resumed". */
function resumeFailed(a: Attempt): boolean {
  return !a.started || /no conversation found|session/i.test(a.error ?? '');
}

function finish(a: Attempt, send: (e: ChatEvent) => void, onFailure: (m: string) => void): void {
  if (a.ok) return;
  for (const e of a.held) send(e);
  // query() throws after an error result; the mapper already produced `error` for it.
  if (!a.ended && !a.held.length) send({ type: 'error', message: 'internal error' });
  onFailure(`chat run failed: ${a.error}`);
}
