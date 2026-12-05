import { chatEventSchemas } from '@agent/contracts';
import type { ChatEvent } from './types';

/** A raw SSE frame: an `event:` name plus its concatenated `data:` lines. */
export interface RawSSEFrame {
  event: string;
  data: string;
}

/**
 * Incremental SSE framing. `feed()` accepts arbitrary chunk boundaries (a frame
 * may be split across network reads) and returns whatever complete frames are
 * now available. Frames are separated by a blank line per the SSE spec.
 */
export class SSEDecoder {
  private buffer = '';

  feed(chunk: string): RawSSEFrame[] {
    this.buffer += chunk;
    const frames: RawSSEFrame[] = [];

    let sep: number;
    // Handle both \n\n and \r\n\r\n frame separators.
    while ((sep = this.nextSeparator()) !== -1) {
      const rawFrame = this.buffer.slice(0, sep);
      this.buffer = this.buffer.slice(this.separatorEnd(sep));
      const frame = this.parseFrame(rawFrame);
      if (frame) frames.push(frame);
    }
    return frames;
  }

  private nextSeparator(): number {
    const lf = this.buffer.indexOf('\n\n');
    const crlf = this.buffer.indexOf('\r\n\r\n');
    if (lf === -1) return crlf;
    if (crlf === -1) return lf;
    return Math.min(lf, crlf);
  }

  private separatorEnd(sep: number): number {
    return this.buffer.startsWith('\r\n\r\n', sep) ? sep + 4 : sep + 2;
  }

  private parseFrame(raw: string): RawSSEFrame | null {
    let event = 'message';
    const dataLines: string[] = [];
    for (const line of raw.split(/\r?\n/)) {
      if (line.startsWith(':')) continue; // comment
      if (line.startsWith('event:')) {
        event = line.slice('event:'.length).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice('data:'.length).replace(/^ /, ''));
      }
    }
    if (dataLines.length === 0) return null;
    return { event, data: dataLines.join('\n') };
  }
}

/**
 * Validate a raw frame against the chat event contract. Unknown event names or
 * payloads that fail schema validation become an `error` ChatEvent.
 */
export function toChatEvent(frame: RawSSEFrame): ChatEvent {
  const schema = chatEventSchemas[frame.event as keyof typeof chatEventSchemas];
  if (!schema) {
    return { type: 'error', data: { message: `unknown SSE event: ${frame.event}` } };
  }
  let json: unknown;
  try {
    json = JSON.parse(frame.data);
  } catch {
    return { type: 'error', data: { message: 'invalid SSE JSON' } };
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    return { type: 'error', data: { message: 'SSE payload failed validation' } };
  }
  return { type: frame.event, data: parsed.data } as ChatEvent;
}
