import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Split text into speakable sentences. Pure + exported so it can be unit
 * tested independently of the speechSynthesis API (which jsdom lacks).
 */
export function splitIntoSentences(text: string): string[] {
  const matches = text.match(/[^.!?\n]+[.!?]+["')\]]?|[^.!?\n]+(?:\n|$)/g);
  if (!matches) return [];
  return matches.map((s) => s.trim()).filter((s) => s.length > 0);
}

export interface Speaker {
  supported: boolean;
  speaking: boolean;
  /** Speak a complete block of text (e.g. "Read aloud" on the brief). */
  speak: (text: string) => void;
  /** Feed accumulating text during streaming; newly completed sentences speak. */
  speakStreaming: (accumulatedText: string) => void;
  /** Flush the final partial sentence once a stream ends. */
  endStreaming: () => void;
  /** Stop all speech and reset streaming state. */
  stop: () => void;
}

/**
 * Wraps the browser speechSynthesis API. Isolated in a hook so it can later be
 * swapped for a server-side TTS without touching screens.
 */
export function useSpeaker(lang = 'en-US'): Speaker {
  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const [speaking, setSpeaking] = useState(false);
  // How many sentences of the current stream have already been enqueued.
  const spokenCount = useRef(0);

  const enqueue = useCallback(
    (sentence: string) => {
      if (!supported || !sentence) return;
      const u = new SpeechSynthesisUtterance(sentence);
      u.lang = lang;
      u.onstart = () => setSpeaking(true);
      u.onend = () => setSpeaking(window.speechSynthesis.speaking);
      window.speechSynthesis.speak(u);
    },
    [supported, lang],
  );

  const stop = useCallback(() => {
    if (!supported) return;
    window.speechSynthesis.cancel();
    spokenCount.current = 0;
    setSpeaking(false);
  }, [supported]);

  const speak = useCallback(
    (text: string) => {
      if (!supported) return;
      window.speechSynthesis.cancel();
      spokenCount.current = 0;
      for (const sentence of splitIntoSentences(text)) enqueue(sentence);
    },
    [supported, enqueue],
  );

  const speakStreaming = useCallback(
    (accumulatedText: string) => {
      if (!supported) return;
      const sentences = splitIntoSentences(accumulatedText);
      // Only the *last* sentence may still be mid-stream; speak completed ones.
      const complete = sentences.slice(0, Math.max(0, sentences.length - 1));
      for (let i = spokenCount.current; i < complete.length; i++) {
        enqueue(complete[i]!);
      }
      spokenCount.current = Math.max(spokenCount.current, complete.length);
    },
    [supported, enqueue],
  );

  const endStreaming = useCallback(() => {
    // The final sentence has no trailing newline; replay to flush the tail.
    spokenCount.current = 0;
  }, []);

  // Cancel any speech if the component using the speaker unmounts.
  useEffect(() => () => stop(), [stop]);

  return { supported, speaking, speak, speakStreaming, endStreaming, stop };
}
