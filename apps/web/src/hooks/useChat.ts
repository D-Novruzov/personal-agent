import { useEffect, useRef } from 'react';
import { useChatContext, type ChatListener } from './ChatProvider';

export type { ChatMessage, ToolActivity } from './ChatProvider';

/**
 * The app's single chat conversation (owned by ChatProvider). Every screen
 * that calls this sees the same messages; options are this screen's TTS
 * callbacks and apply only while it is mounted.
 */
export function useChat(options: ChatListener = {}) {
  const chat = useChatContext();
  const latest = useRef(options);
  latest.current = options;

  const { listen } = chat;
  useEffect(
    () =>
      listen({
        onAssistantProgress: (full, voice) => latest.current.onAssistantProgress?.(full, voice),
        onAssistantDone: (voice) => latest.current.onAssistantDone?.(voice),
      }),
    [listen],
  );

  return {
    messages: chat.messages,
    tools: chat.tools,
    streaming: chat.streaming,
    send: chat.send,
    stop: chat.stop,
    newSession: chat.newSession,
  };
}
