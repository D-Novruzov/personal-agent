import { BUILTIN, shortName } from './tool-names';

/** What the SDK reports at startup (system/init), used to verify the setup. */
export interface InitInfo {
  tools: string[];
  skills: string[];
  model: string;
  mcpServers: Array<{ name: string; status: string }>;
}

/** The final result message, as the docs say to read it. */
export interface ResultInfo {
  subtype: string;
  isError: boolean;
  text: string;
  structuredOutput?: unknown;
}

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
};

/**
 * Translates raw SDK messages into {@link AgentEvent}s and records the init and
 * result messages. Only the main thread is surfaced (subagent traffic stays
 * internal) and the SDK's own StructuredOutput tool is hidden.
 */
export class SdkEventMapper {
  private readonly toolNames = new Map<string, string>();
  private readonly hidden = new Set<string>();
  sessionId: string | undefined;
  init: InitInfo | undefined;
  result: ResultInfo | undefined;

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
      structured_output?: unknown;
      tools?: string[];
      skills?: string[];
      model?: string;
      mcp_servers?: Array<{ name: string; status: string }>;
    };
    if (m.session_id) this.sessionId = m.session_id;

    if (m.type === 'system' && m.subtype === 'init') {
      this.init = {
        tools: m.tools ?? [],
        skills: m.skills ?? [],
        model: m.model ?? '',
        mcpServers: m.mcp_servers ?? [],
      };
      return [];
    }

    if (m.type === 'result') {
      const isError = m.subtype !== 'success' || m.is_error === true;
      this.result = {
        subtype: m.subtype ?? 'unknown',
        isError,
        text: m.result ?? (m.errors ?? []).join('; '),
        structuredOutput: m.structured_output,
      };
      return isError
        ? [{ type: 'error', message: this.result.text || `run ended: ${this.result.subtype}` }]
        : [{ type: 'done', sessionId: this.sessionId ?? '' }];
    }

    if (m.parent_tool_use_id) return [];

    switch (m.type) {
      case 'stream_event': {
        const e = m.event;
        if (e?.type === 'content_block_delta' && e.delta?.type === 'text_delta' && e.delta.text) {
          return [{ type: 'token', text: e.delta.text }];
        }
        if (e?.type === 'content_block_start' && e.content_block?.type.endsWith('tool_use')) {
          const { id, name } = e.content_block;
          if (!id || !name) return [];
          if (name === BUILTIN.STRUCTURED_OUTPUT) {
            this.hidden.add(id);
            return [];
          }
          this.toolNames.set(id, shortName(name));
          return [{ type: 'tool', name: shortName(name), status: 'start' }];
        }
        return [];
      }
      case 'user': {
        const content = Array.isArray(m.message?.content) ? m.message.content : [];
        return content
          .filter(
            (b) => b.type === 'tool_result' && b.tool_use_id && !this.hidden.has(b.tool_use_id),
          )
          .map((b) => ({
            type: 'tool' as const,
            name: this.toolNames.get(b.tool_use_id as string) ?? 'tool',
            status: b.is_error ? ('error' as const) : ('done' as const),
          }));
      }
      default:
        return [];
    }
  }
}
