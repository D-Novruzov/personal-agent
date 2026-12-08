import { shortName, type SdkMessage } from '@agent/agent';

/** Chat SSE events (the contract in libs/contracts/src/web.ts). */
export type ChatEvent =
  | { type: 'token'; text: string }
  | { type: 'tool'; name: string; status: 'start' | 'done' | 'error' }
  | { type: 'done'; sessionId: string }
  | { type: 'error'; message: string }
  | { type: 'reset'; message: string };

/**
 * Translates SDK messages into chat SSE events. Only the main thread is
 * surfaced; subagent traffic (parent_tool_use_id set) stays internal.
 */
export class SseEventMapper {
  private readonly toolNames = new Map<string, string>();
  /** True once the result message arrived (query() may still throw afterwards). */
  ended = false;

  map(message: SdkMessage): ChatEvent[] {
    switch (message.type) {
      case 'result': {
        this.ended = true;
        if (message.subtype === 'success' && !message.is_error) {
          return [{ type: 'done', sessionId: message.session_id }];
        }
        const text = message.subtype === 'success' ? message.result : message.errors.join('; ');
        return [{ type: 'error', message: text || `run ended: ${message.subtype}` }];
      }
      case 'stream_event': {
        if (message.parent_tool_use_id) return [];
        const e = message.event;
        if (e.type === 'content_block_delta' && e.delta.type === 'text_delta') {
          return e.delta.text ? [{ type: 'token', text: e.delta.text }] : [];
        }
        if (e.type === 'content_block_start' && e.content_block.type.endsWith('tool_use')) {
          const block = e.content_block as { id: string; name: string };
          const name = shortName(block.name);
          this.toolNames.set(block.id, name);
          return [{ type: 'tool', name, status: 'start' }];
        }
        return [];
      }
      case 'user': {
        if (message.parent_tool_use_id) return [];
        const content = Array.isArray(message.message.content) ? message.message.content : [];
        return content.flatMap((b) =>
          b.type === 'tool_result'
            ? [
                {
                  type: 'tool' as const,
                  name: this.toolNames.get(b.tool_use_id) ?? 'tool',
                  status: b.is_error ? ('error' as const) : ('done' as const),
                },
              ]
            : [],
        );
      }
      default:
        return [];
    }
  }
}
