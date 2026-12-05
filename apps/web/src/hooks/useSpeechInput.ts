import { useCallback, useEffect, useRef, useState } from 'react';

// Minimal typing for the Web Speech API (not in the TS DOM lib).
interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export interface SpeechInput {
  supported: boolean;
  listening: boolean;
  transcript: string;
  error: string | null;
  start: () => void;
  stop: () => void;
}

/**
 * Push-to-talk speech recognition. Feature-detected so callers can hide the
 * mic when unsupported. Isolated in a hook to allow a server-side STT swap.
 * `onFinal` fires with the recognized text when a session ends.
 */
export function useSpeechInput(lang = 'en-US', onFinal?: (text: string) => void): SpeechInput {
  const ctor = getRecognitionCtor();
  const supported = ctor !== null;
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [error, setError] = useState<string | null>(null);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const finalRef = useRef('');

  const start = useCallback(() => {
    if (!ctor) return;
    setError(null);
    setTranscript('');
    finalRef.current = '';

    const rec = new ctor();
    rec.lang = lang;
    rec.continuous = false;
    rec.interimResults = true;
    rec.onresult = (event) => {
      let text = '';
      for (let i = 0; i < event.results.length; i++) {
        text += event.results[i]?.[0]?.transcript ?? '';
      }
      finalRef.current = text;
      setTranscript(text);
    };
    rec.onerror = (event) => setError(event.error);
    rec.onend = () => {
      setListening(false);
      const text = finalRef.current.trim();
      if (text) onFinal?.(text);
    };
    recRef.current = rec;
    rec.start();
    setListening(true);
  }, [ctor, lang, onFinal]);

  const stop = useCallback(() => {
    recRef.current?.stop();
  }, []);

  useEffect(() => () => recRef.current?.stop(), []);

  return { supported, listening, transcript, error, start, stop };
}
