import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useApiClient } from '../api';
import type { VoiceLanguage } from '../api/types';

export interface ChatMessage {
  id: string;
  /** 'notice' is a small system line (e.g. "Earlier context was reset…"). */
  role: 'user' | 'assistant' | 'notice';
  text: string;
  /** False while an assistant reply is still streaming. */
  complete?: boolean;
}

export interface ToolActivity {
  name: string;
  status: 'start' | 'done' | 'error';
}

/** Per-screen callbacks (TTS); the provider calls whichever screen is mounted. */
export interface ChatListener {
  onAssistantProgress?: (fullText: string, voiceMode: boolean) => void;
  onAssistantDone?: (voiceMode: boolean) => void;
}

export interface ChatState {
  messages: ChatMessage[];
  tools: ToolActivity[];
  streaming: boolean;
  /** `voiceLanguage`: the dictation language when the message was dictated. */
  send: (message: string, voiceMode: boolean, voiceLanguage?: VoiceLanguage) => Promise<void>;
  stop: () => void;
  newSession: () => void;
  /** Registers a listener; returns the unregister function. */
  listen: (listener: ChatListener) => () => void;
}

/** sessionStorage: survives tab switches and reloads, gone when the tab closes. */
export const CHAT_STORAGE_KEY = 'emzo.chat.v1';
export const MAX_STORED_MESSAGES = 100;
export const INTERRUPTED = '(interrupted)';

interface Stored {
  messages: ChatMessage[];
  sessionId?: string;
}

const rid = () => Math.random().toString(36).slice(2, 10);

export function loadStoredChat(): Stored {
  try {
    const raw = sessionStorage.getItem(CHAT_STORAGE_KEY);
    if (!raw) return { messages: [] };
    const parsed = JSON.parse(raw) as Partial<Stored>;
    const messages = Array.isArray(parsed.messages)
      ? parsed.messages
          .filter(
            (m): m is ChatMessage =>
              !!m &&
              typeof m.id === 'string' &&
              typeof m.text === 'string' &&
              ['user', 'assistant', 'notice'].includes(m.role),
          )
          // A reply that was streaming when the page went away will never finish.
          .map((m) =>
            m.role === 'assistant' && m.complete === false
              ? { ...m, text: m.text ? `${m.text} ${INTERRUPTED}` : INTERRUPTED, complete: true }
              : m,
          )
      : [];
    return {
      messages,
      sessionId: typeof parsed.sessionId === 'string' ? parsed.sessionId : undefined,
    };
  } catch {
    return { messages: [] };
  }
}

function saveChat(state: Stored): void {
  try {
    if (!state.messages.length && !state.sessionId) {
      sessionStorage.removeItem(CHAT_STORAGE_KEY);
      return;
    }
    sessionStorage.setItem(
      CHAT_STORAGE_KEY,
      JSON.stringify({
        messages: state.messages.slice(-MAX_STORED_MESSAGES),
        sessionId: state.sessionId,
      }),
    );
  } catch {
    // Storage full or unavailable (private mode): the chat still works in memory.
  }
}

const ChatContext = createContext<ChatState | null>(null);

/**
 * The single chat conversation of the app. Mounted above the router so it
 * survives screen changes; a stream in progress keeps running while the user
 * is on another screen. No server-side history: the transcript lives in the
 * SDK session and, for display, in sessionStorage until the tab is closed.
 */
export function ChatProvider({ children }: { children: ReactNode }) {
  const api = useApiClient();
  const initial = useMemo(loadStoredChat, []);
  const [messages, setMessages] = useState<ChatMessage[]>(initial.messages);
  const [tools, setTools] = useState<ToolActivity[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [sessionId, setSessionId] = useState<string | undefined>(initial.sessionId);
  const sessionRef = useRef(sessionId);
  const streamingRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  /** Bumped by New chat so callbacks of an abandoned stream are ignored. */
  const generation = useRef(0);
  const listeners = useRef(new Set<ChatListener>());

  useEffect(() => {
    saveChat({ messages, sessionId });
  }, [messages, sessionId]);

  const send = useCallback(
    async (message: string, voiceMode: boolean, voiceLanguage?: VoiceLanguage) => {
      if (!message.trim() || streamingRef.current) return;
      const gen = generation.current;
      const live = () => gen === generation.current;
      const assistantId = rid();
      setMessages((m) => [
        ...m,
        { id: rid(), role: 'user', text: message },
        { id: assistantId, role: 'assistant', text: '', complete: false },
      ]);
      setTools([]);
      streamingRef.current = true;
      setStreaming(true);

      let full = '';
      const controller = new AbortController();
      abortRef.current = controller;
      const patch = (fn: (msg: ChatMessage) => ChatMessage) =>
        setMessages((m) => m.map((msg) => (msg.id === assistantId ? fn(msg) : msg)));

      try {
        await api.chat(
          {
            message,
            sessionId: sessionRef.current,
            voiceMode,
            ...(voiceMode && voiceLanguage ? { voiceLanguage } : {}),
          },
          {
            onToken: (text) => {
              if (!live()) return;
              full += text;
              patch((msg) => ({ ...msg, text: full }));
              listeners.current.forEach((l) => l.onAssistantProgress?.(full, voiceMode));
            },
            onTool: (name, status) => {
              if (live()) setTools((t) => [...t.filter((x) => x.name !== name), { name, status }]);
            },
            onReset: (note) => {
              if (!live()) return;
              sessionRef.current = undefined;
              setSessionId(undefined);
              // The note goes just before the reply it applies to.
              setMessages((m) => {
                const i = m.findIndex((msg) => msg.id === assistantId);
                const notice: ChatMessage = { id: rid(), role: 'notice', text: note };
                return i < 0 ? [...m, notice] : [...m.slice(0, i), notice, ...m.slice(i)];
              });
            },
            onDone: (sid) => {
              if (!live()) return;
              sessionRef.current = sid;
              setSessionId(sid);
              listeners.current.forEach((l) => l.onAssistantDone?.(voiceMode));
            },
            onError: (msg) => {
              if (live()) patch((x) => ({ ...x, text: `⚠️ ${msg}` }));
            },
          },
          controller.signal,
        );
      } catch (err) {
        if (live() && !controller.signal.aborted) {
          patch((x) => ({ ...x, text: `⚠️ ${err instanceof Error ? err.message : String(err)}` }));
        }
      } finally {
        if (live()) {
          patch((x) => ({ ...x, complete: true }));
          streamingRef.current = false;
          setStreaming(false);
        }
      }
    },
    [api],
  );

  const stop = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const newSession = useCallback(() => {
    generation.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    sessionRef.current = undefined;
    streamingRef.current = false;
    setSessionId(undefined);
    setMessages([]);
    setTools([]);
    setStreaming(false);
    try {
      sessionStorage.removeItem(CHAT_STORAGE_KEY);
    } catch {
      // ignore
    }
  }, []);

  const listen = useCallback((listener: ChatListener) => {
    listeners.current.add(listener);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);

  const value = useMemo<ChatState>(
    () => ({ messages, tools, streaming, send, stop, newSession, listen }),
    [messages, tools, streaming, send, stop, newSession, listen],
  );
  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}

export function useChatContext(): ChatState {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error('useChat must be used inside <ChatProvider>');
  return ctx;
}
