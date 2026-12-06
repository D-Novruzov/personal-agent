import { unqualify } from './tool-registry';

/** Normalised run events (they map 1:1 onto the chat SSE contract). */
export type AgentEvent =
  | { type: 'token'; text: string }
  | { type: 'tool'; name: string; status: 'start' | 'done' | 'error' }
  | { type: 'done'; sessionId: string }
  | { type: 'error'; message: string };

type Block = {
  type: string;
  id?: string;
  name?: string;
  tool_use_id?: string;
  is_error?: boolean;
  text?: string;
};

/**
 * Translates raw SDK messages into {@link AgentEvent}s. Only the main thread
 * is surfaced (subagent traffic stays internal). Kept SDK-shape-tolerant on
 * purpose: unknown messages are ignored.
 */
export class SdkEventMapper {
  private readonly toolNames = new Map<string, string>();
  sessionId: string | undefined;
  resultText = '';
  isError = false;

  map(msg: unknown): AgentEvent[] {
    const m = msg as {
      type: string;
      subtype?: string;
      session_id?: string;
      parent_tool_use_id?: string | null;
      event?: { type: string; delta?: { type: string; text?: string }; content_block?: Block };
      message?: { content?: Block[] | string };
      result?: string;
      is_error?: boolean;
      errors?: string[];
    };
    if (m.session_id) this.sessionId = m.session_id;
    if (m.parent_tool_use_id) return [];

    switch (m.type) {
      case 'stream_event': {
        const e = m.event;
        if (e?.type === 'content_block_delta' && e.delta?.type === 'text_delta' && e.delta.text) {
          return [{ type: 'token', text: e.delta.text }];
        }
        if (e?.type === 'content_block_start' && e.content_block?.type.endsWith('tool_use')) {
          const { id, name } = e.content_block;
          if (id && name) this.toolNames.set(id, unqualify(name));
          return name ? [{ type: 'tool', name: unqualify(name), status: 'start' }] : [];
        }
        return [];
      }
      case 'user': {
        const content = Array.isArray(m.message?.content) ? m.message.content : [];
        return content
          .filter((b) => b.type === 'tool_result' && b.tool_use_id)
          .map((b) => ({
            type: 'tool' as const,
            name: this.toolNames.get(b.tool_use_id as string) ?? 'tool',
            status: b.is_error ? ('error' as const) : ('done' as const),
          }));
      }
      case 'result': {
        this.isError = m.subtype !== 'success' || m.is_error === true;
        this.resultText = m.result ?? (m.errors ?? []).join('; ');
        return this.isError
          ? [{ type: 'error', message: this.resultText || `run ended: ${m.subtype}` }]
          : [{ type: 'done', sessionId: this.sessionId ?? '' }];
      }
      default:
        return [];
    }
  }
}
