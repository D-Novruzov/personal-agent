import { useCallback, useEffect, useRef, useState } from 'react';

/** The languages replies come in. */
export type SpeechLang = 'en' | 'ka';

/**
 * Split text into speakable sentences. Pure + exported so it can be unit
 * tested independently of the speechSynthesis API (which jsdom lacks).
 */
export function splitIntoSentences(text: string): string[] {
  const matches = text.match(/[^.!?\n]+[.!?]+["')\]]?|[^.!?\n]+(?:\n|$)/g);
  if (!matches) return [];
  return matches.map((s) => s.trim()).filter((s) => s.length > 0);
}

const GEORGIAN = /[Ⴀ-ჿᲐ-Ჿⴀ-⴯]/g;
const LATIN = /[A-Za-z]/g;

/** Georgian if Georgian letters are at least as many as Latin ones; null for no letters. */
export function languageOfText(text: string): SpeechLang | null {
  const ka = text.match(GEORGIAN)?.length ?? 0;
  const latin = text.match(LATIN)?.length ?? 0;
  if (ka === 0 && latin === 0) return null;
  return ka >= latin ? 'ka' : 'en';
}

/** The part of SpeechSynthesisVoice we use (a fake in tests). */
export interface VoiceLike {
  lang: string;
  name: string;
  default?: boolean;
  localService?: boolean;
}

const norm = (lang: string) => lang.toLowerCase().replace('_', '-');
const PREFERRED: Record<SpeechLang, string[]> = { en: ['en-us', 'en-gb'], ka: ['ka-ge'] };

/**
 * A voice for `lang`, or null if the device has none — then nothing is read:
 * Georgian is never read with an English voice.
 */
export function pickVoice<V extends VoiceLike>(voices: readonly V[], lang: SpeechLang): V | null {
  const matching = voices.filter((v) => norm(v.lang).split('-')[0] === lang);
  if (matching.length === 0) return null;
  const preferred = matching.filter((v) => PREFERRED[lang].includes(norm(v.lang)));
  return (
    preferred.find((v) => v.localService) ??
    preferred[0] ??
    matching.find((v) => v.default) ??
    matching[0] ??
    null
  );
}

export const NO_VOICE_NOTE: Record<SpeechLang, string> = {
  ka: 'No Georgian voice on this device; reply shown as text',
  en: 'No English voice on this device; reply shown as text',
};

/**
 * speechSynthesis.getVoices() is empty until the browser has loaded its voices
 * (Chrome on Android loads them asynchronously and fires `voiceschanged`).
 */
export function loadVoices(synth: SpeechSynthesis, timeoutMs = 1500): Promise<SpeechSynthesisVoice[]> {
  const now = synth.getVoices();
  if (now.length > 0) return Promise.resolve(now);
  return new Promise((resolve) => {
    const done = () => {
      synth.removeEventListener('voiceschanged', done);
      clearTimeout(timer);
      resolve(synth.getVoices());
    };
    const timer = setTimeout(done, timeoutMs);
    synth.addEventListener('voiceschanged', done);
  });
}

export interface Speaker {
  supported: boolean;
  speaking: boolean;
  /** E.g. "No Georgian voice on this device; reply shown as text"; null when speech works. */
  notice: string | null;
  /** Speak a complete block of text (e.g. "Read aloud" on the brief). */
  speak: (text: string) => void;
  /** Feed accumulating text during streaming; newly completed sentences speak. */
  speakStreaming: (accumulatedText: string) => void;
  /** The stream ended: speak whatever is left of `finalText`, including its last sentence. */
  endStreaming: (finalText: string) => void;
  /** Stop all speech and reset streaming state. */
  stop: () => void;
}

interface Stream {
  /** Sentences already handed over (spoken, queued or waiting for a voice). */
  taken: number;
  /** Waiting for the voice decision. */
  pending: string[];
  /** undefined = not decided yet; null = no voice for the language (stay silent). */
  voice: SpeechSynthesisVoice | null | undefined;
  deciding: boolean;
}

const freshStream = (): Stream => ({ taken: 0, pending: [], voice: undefined, deciding: false });

/**
 * Wraps the browser speechSynthesis API. The voice is chosen per reply from
 * the reply's own language (its letters; `fallback` when it has none) among
 * speechSynthesis.getVoices(). If the device has no voice for that language,
 * nothing is spoken and `notice` says why. Isolated in a hook so it can later
 * be swapped for a server-side TTS without touching screens.
 */
export function useSpeaker(fallback: SpeechLang = 'en'): Speaker {
  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const [speaking, setSpeaking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const stream = useRef<Stream>(freshStream());
  /** Bumped by stop()/speak(): a voice decision for an older stream is dropped. */
  const generation = useRef(0);
  const fallbackRef = useRef(fallback);
  fallbackRef.current = fallback;

  const utter = useCallback((sentence: string, voice: SpeechSynthesisVoice) => {
    const u = new SpeechSynthesisUtterance(sentence);
    u.voice = voice;
    u.lang = voice.lang;
    u.onstart = () => setSpeaking(true);
    u.onend = () => setSpeaking(window.speechSynthesis.speaking);
    window.speechSynthesis.speak(u);
  }, []);

  /** Speaks (or drops) what is pending in stream `s`, choosing its voice first if needed. */
  const flush = useCallback(
    (s: Stream, textForLanguage: string) => {
      if (s.voice === undefined) {
        if (s.deciding) return;
        s.deciding = true;
        const gen = generation.current;
        const lang = languageOfText(textForLanguage) ?? fallbackRef.current;
        void loadVoices(window.speechSynthesis).then((voices) => {
          if (gen !== generation.current) return;
          const voice = pickVoice(voices, lang);
          s.voice = voice;
          s.deciding = false;
          setNotice(voice ? null : NO_VOICE_NOTE[lang]);
          flush(s, textForLanguage);
        });
        return;
      }
      const sentences = s.pending.splice(0);
      if (s.voice) for (const sentence of sentences) utter(sentence, s.voice);
    },
    [utter],
  );

  const stop = useCallback(() => {
    if (!supported) return;
    generation.current += 1;
    window.speechSynthesis?.cancel();
    stream.current = freshStream();
    setSpeaking(false);
  }, [supported]);

  const speak = useCallback(
    (text: string) => {
      if (!supported) return;
      stop();
      const s = stream.current;
      s.pending = splitIntoSentences(text);
      s.taken = s.pending.length;
      flush(s, text);
    },
    [supported, stop, flush],
  );

  const speakStreaming = useCallback(
    (accumulatedText: string) => {
      if (!supported) return;
      const sentences = splitIntoSentences(accumulatedText);
      // Only the *last* sentence may still be mid-stream; take completed ones.
      const complete = sentences.slice(0, Math.max(0, sentences.length - 1));
      const s = stream.current;
      if (complete.length <= s.taken) return;
      s.pending.push(...complete.slice(s.taken));
      s.taken = complete.length;
      flush(s, accumulatedText);
    },
    [supported, flush],
  );

  const endStreaming = useCallback(
    (finalText: string) => {
      if (!supported) return;
      const s = stream.current;
      const sentences = splitIntoSentences(finalText);
      s.pending.push(...sentences.slice(s.taken));
      s.taken = sentences.length;
      if (s.pending.length > 0) flush(s, finalText);
      // The next reply starts a new stream (and may be in another language);
      // this one finishes on its own once its voice is chosen.
      stream.current = freshStream();
    },
    [supported, flush],
  );

  // Cancel any speech if the component using the speaker unmounts.
  useEffect(() => () => stop(), [stop]);

  return { supported, speaking, notice, speak, speakStreaming, endStreaming, stop };
}
