import { useEffect, useRef, useState } from 'react';
import { useChat } from '../hooks/useChat';
import { useSpeaker } from '../hooks/useSpeaker';
import { useSpeechInput } from '../hooks/useSpeechInput';
import { ToolChip } from '../components/ToolChip';

export function ChatScreen() {
  const lang = navigator.language || 'en-US';
  const speaker = useSpeaker(lang);

  const chat = useChat({
    onAssistantProgress: (full, voiceMode) => {
      if (voiceMode && speaker.supported) speaker.speakStreaming(full);
    },
    onAssistantDone: () => speaker.endStreaming(),
  });

  const [input, setInput] = useState('');
  const speech = useSpeechInput(lang, (text) => void chat.send(text, true));
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [chat.messages]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    void chat.send(input, false);
    setInput('');
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2 dark:border-slate-800">
        <h1 className="text-base font-semibold">Chat</h1>
        <button
          onClick={chat.newSession}
          className="rounded-lg px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          New chat
        </button>
      </div>

      <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto p-4">
        {chat.messages.length === 0 && (
          <p className="mt-10 text-center text-sm text-slate-400">
            Ask about your email, markets, or deadlines.
          </p>
        )}
        {chat.messages.map((m) =>
          m.role === 'notice' ? (
            <p key={m.id} role="note" className="text-center text-xs text-slate-400">
              {m.text}
            </p>
          ) : (
            <div
              key={m.id}
              className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm ${
                m.role === 'user'
                  ? 'ml-auto bg-blue-600 text-white'
                  : 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100'
              }`}
            >
              {m.text || <span className="opacity-60">…</span>}
            </div>
          ),
        )}
        {chat.tools.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {chat.tools.map((t) => (
              <ToolChip key={t.name} tool={t} />
            ))}
          </div>
        )}
        {speaker.speaking && (
          <button
            onClick={speaker.stop}
            className="rounded-full bg-slate-200 px-3 py-1 text-xs dark:bg-slate-700"
          >
            ⏹ Stop speaking
          </button>
        )}
      </div>

      <form
        onSubmit={submit}
        className="flex items-center gap-2 border-t border-slate-200 p-3 dark:border-slate-800"
      >
        {speech.supported && (
          <button
            type="button"
            onMouseDown={speech.start}
            onMouseUp={speech.stop}
            onTouchStart={speech.start}
            onTouchEnd={speech.stop}
            aria-label="Push to talk"
            aria-pressed={speech.listening}
            className={`shrink-0 rounded-full p-2.5 text-lg ${
              speech.listening ? 'bg-red-500 text-white' : 'bg-slate-100 dark:bg-slate-800'
            }`}
          >
            🎙️
          </button>
        )}
        <input
          value={speech.listening ? speech.transcript : input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={speech.listening ? 'Listening…' : 'Message'}
          aria-label="Message"
          disabled={speech.listening}
          className="min-w-0 flex-1 rounded-full border border-slate-300 bg-transparent px-4 py-2 text-sm outline-none focus:border-blue-500 dark:border-slate-700"
        />
        <button
          type="submit"
          disabled={chat.streaming || !input.trim()}
          className="shrink-0 rounded-full bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
        >
          Send
        </button>
      </form>
    </div>
  );
}
