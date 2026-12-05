import { useCallback, useRef, useState } from 'react';
import { useApiClient } from '../api';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

export interface ToolActivity {
  name: string;
  status: 'start' | 'done' | 'error';
}

interface UseChatOptions {
  /** Called with the running assistant text as tokens arrive (for TTS). */
  onAssistantProgress?: (fullText: string, voiceMode: boolean) => void;
  /** Called when a response completes (flush TTS tail). */
  onAssistantDone?: (voiceMode: boolean) => void;
}

const rid = () => Math.random().toString(36).slice(2, 10);

/** Owns chat UI state and drives the streaming ApiClient.chat call. */
export function useChat(options: UseChatOptions = {}) {
  const api = useApiClient();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [tools, setTools] = useState<ToolActivity[]>([]);
  const [streaming, setStreaming] = useState(false);
  const sessionId = useRef<string | undefined>(undefined);
  const abortRef = useRef<AbortController | null>(null);

  const send = useCallback(
    async (message: string, voiceMode: boolean) => {
      if (!message.trim() || streaming) return;
      const assistantId = rid();
      setMessages((m) => [
        ...m,
        { id: rid(), role: 'user', text: message },
        { id: assistantId, role: 'assistant', text: '' },
      ]);
      setTools([]);
      setStreaming(true);

      let full = '';
      const controller = new AbortController();
      abortRef.current = controller;

      await api.chat(
        { message, sessionId: sessionId.current, voiceMode },
        {
          onToken: (text) => {
            full += text;
            setMessages((m) =>
              m.map((msg) => (msg.id === assistantId ? { ...msg, text: full } : msg)),
            );
            options.onAssistantProgress?.(full, voiceMode);
          },
          onTool: (name, status) =>
            setTools((t) => [...t.filter((x) => x.name !== name), { name, status }]),
          onDone: (sid) => {
            sessionId.current = sid;
            options.onAssistantDone?.(voiceMode);
          },
          onError: (msg) =>
            setMessages((m) =>
              m.map((x) =>
                x.id === assistantId ? { ...x, text: `⚠️ ${msg}` } : x,
              ),
            ),
        },
        controller.signal,
      );
      setStreaming(false);
    },
    [api, streaming, options],
  );

  const stop = useCallback(() => {
    abortRef.current?.abort();
    setStreaming(false);
  }, []);

  const newSession = useCallback(() => {
    abortRef.current?.abort();
    sessionId.current = undefined;
    setMessages([]);
    setTools([]);
    setStreaming(false);
  }, []);

  return { messages, tools, streaming, send, stop, newSession };
}
