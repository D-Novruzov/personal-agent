import { useEffect, useRef, useState } from 'react';
import { useChat } from '../hooks/useChat';
import { useSetVoiceLanguage, useSettings } from '../hooks/queries';
import { useSpeaker, type SpeechLang } from '../hooks/useSpeaker';
import { useSpeechInput } from '../hooks/useSpeechInput';
import { ToolChip } from '../components/ToolChip';
import type { VoiceLanguage } from '../api/types';

/** Default until the settings load (the server's default too). */
const DEFAULT_VOICE: VoiceLanguage = 'ka-GE';
const TOGGLE_LABEL: Record<VoiceLanguage, string> = { 'en-US': 'EN', 'ka-GE': 'ქა' };
const LANGUAGE_NAME: Record<VoiceLanguage, string> = { 'en-US': 'English', 'ka-GE': 'Georgian' };
const OTHER: Record<VoiceLanguage, VoiceLanguage> = { 'en-US': 'ka-GE', 'ka-GE': 'en-US' };

const join = (base: string, text: string) => (base && text ? `${base} ${text}` : base || text);

export function ChatScreen() {
  const settings = useSettings();
  const setVoiceLanguage = useSetVoiceLanguage();
  const voiceLanguage = settings.data?.voiceLanguage ?? DEFAULT_VOICE;
  const replyLanguage = settings.data?.replyLanguage ?? 'auto';
  // A reply with no letters to judge by is read in the language it should be in.
  const expected: SpeechLang =
    replyLanguage === 'auto' ? (voiceLanguage === 'ka-GE' ? 'ka' : 'en') : replyLanguage;
  const speaker = useSpeaker(expected);
  const lastReply = useRef('');

  const chat = useChat({
    onAssistantProgress: (full, voiceMode) => {
      lastReply.current = full;
      if (voiceMode && speaker.supported) speaker.speakStreaming(full);
    },
    onAssistantDone: (voiceMode) => {
      if (voiceMode && speaker.supported) speaker.endStreaming(lastReply.current);
    },
  });

  const [input, setInput] = useState('');
  /** The text in the box came (at least partly) from dictation. */
  const [dictated, setDictated] = useState(false);
  /** What was typed before the current dictation started; the transcript goes after it. */
  const base = useRef('');
  const speech = useSpeechInput(voiceLanguage, (text) => {
    setInput(join(base.current, text));
    if (text) setDictated(true);
  });
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [chat.messages]);

  const toggleMic = () => {
    if (speech.listening) {
      speech.stop();
      return;
    }
    speaker.stop();
    base.current = input.trim();
    speech.start();
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || chat.streaming) return;
    if (speech.listening) speech.stop();
    lastReply.current = '';
    void chat.send(input.trim(), dictated, dictated ? voiceLanguage : undefined);
    setInput('');
    setDictated(false);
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
        {speaker.notice && (
          <p role="status" className="text-center text-xs text-slate-400">
            {speaker.notice}
          </p>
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

      {speech.error && (
        <p role="alert" className="px-4 pb-1 text-sm text-red-600">
          {speech.error}
        </p>
      )}
      <form
        onSubmit={submit}
        className="flex items-center gap-2 border-t border-slate-200 p-3 dark:border-slate-800"
      >
        {speech.supported && (
          <>
            <button
              type="button"
              onClick={() => setVoiceLanguage.mutate(OTHER[voiceLanguage])}
              disabled={!settings.data || speech.listening}
              aria-label={`Dictation language: ${LANGUAGE_NAME[voiceLanguage]}. Switch to ${LANGUAGE_NAME[OTHER[voiceLanguage]]}`}
              className="shrink-0 rounded-full border border-slate-300 px-2.5 py-2 text-xs font-semibold disabled:opacity-50 dark:border-slate-700"
            >
              {TOGGLE_LABEL[voiceLanguage]}
            </button>
            <button
              type="button"
              onClick={toggleMic}
              aria-label={speech.listening ? 'Stop dictation' : 'Dictate'}
              aria-pressed={speech.listening}
              className={`shrink-0 rounded-full p-2.5 text-lg ${
                speech.listening ? 'bg-red-500 text-white' : 'bg-slate-100 dark:bg-slate-800'
              }`}
            >
              🎙️
            </button>
          </>
        )}
        <input
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            if (!e.target.value.trim()) setDictated(false);
          }}
          placeholder={speech.listening ? 'Listening…' : 'Message'}
          aria-label="Message"
          readOnly={speech.listening}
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
