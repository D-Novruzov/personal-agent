import { useCallback, useEffect, useRef, useState } from 'react';
import type { VoiceLanguage } from '../api/types';

// Minimal typing for the Web Speech API (not in the TS DOM lib).
interface RecognitionResultLike {
  isFinal?: boolean;
  [index: number]: { transcript: string } | undefined;
  length: number;
}
export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  onresult: ((event: { results: ArrayLike<RecognitionResultLike> }) => void) | null;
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

const LANGUAGE_NAME: Record<VoiceLanguage, string> = { 'en-US': 'English', 'ka-GE': 'Georgian' };

/** What to show for a recognition error; null for errors the user caused on purpose (stop). */
export function speechErrorText(code: string, lang: VoiceLanguage): string | null {
  switch (code) {
    case 'aborted':
      return null;
    case 'no-speech':
      return "Didn't hear anything. Tap the mic and try again.";
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Allow the microphone for this site in Chrome settings';
    case 'network':
      return 'Speech recognition needs a network connection. Check it and try again.';
    case 'language-not-supported':
      return `${LANGUAGE_NAME[lang]} speech recognition isn't available on this device.`;
    case 'audio-capture':
      return 'No microphone found.';
    default:
      return `Speech recognition failed (${code}).`;
  }
}

export interface SpeechInput {
  supported: boolean;
  listening: boolean;
  /** Human-readable error of the last session, or null. */
  error: string | null;
  start: () => void;
  stop: () => void;
}

/**
 * Speech recognition in `lang` (the voiceLanguage setting — never
 * navigator.language). Interim and final text go to `onTranscript` as the user
 * speaks, so the caller can put them in the text box; nothing is ever sent
 * automatically. Feature-detected so callers can hide the mic when unsupported.
 */
export function useSpeechInput(
  lang: VoiceLanguage,
  onTranscript: (text: string, final: boolean) => void,
): SpeechInput {
  const ctor = getRecognitionCtor();
  const supported = ctor !== null;
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const onTranscriptRef = useRef(onTranscript);
  onTranscriptRef.current = onTranscript;

  const start = useCallback(() => {
    if (!ctor) return;
    setError(null);
    recRef.current?.stop();

    const rec = new ctor();
    rec.lang = lang;
    rec.continuous = false;
    rec.interimResults = true;
    rec.onresult = (event) => {
      let text = '';
      let final = true;
      for (let i = 0; i < event.results.length; i++) {
        const result = event.results[i];
        text += result?.[0]?.transcript ?? '';
        if (!result?.isFinal) final = false;
      }
      onTranscriptRef.current(text.trim(), final);
    };
    rec.onerror = (event) => setError(speechErrorText(event.error, lang));
    rec.onend = () => {
      if (recRef.current === rec) recRef.current = null;
      setListening(false);
    };
    recRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch (err) {
      recRef.current = null;
      setError(`Could not start speech recognition: ${err instanceof Error ? err.message : String(err)}`);
    }
  }, [ctor, lang]);

  const stop = useCallback(() => {
    recRef.current?.stop();
  }, []);

  useEffect(() => () => recRef.current?.stop(), []);

  return { supported, listening, error, start, stop };
}
