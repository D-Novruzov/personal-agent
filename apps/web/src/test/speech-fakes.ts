// Hand-written Web Speech API fakes (jsdom has neither recognition nor synthesis).
import type { SpeechRecognitionLike } from '../hooks/useSpeechInput';

export class FakeRecognition implements SpeechRecognitionLike {
  static instances: FakeRecognition[] = [];
  lang = '';
  continuous = true;
  interimResults = false;
  started = false;
  onresult: SpeechRecognitionLike['onresult'] = null;
  onerror: SpeechRecognitionLike['onerror'] = null;
  onend: SpeechRecognitionLike['onend'] = null;
  constructor() {
    FakeRecognition.instances.push(this);
  }
  start() {
    this.started = true;
  }
  stop() {
    this.end();
  }
  /** Emit a recognition result (interim unless `final`). */
  say(text: string, final = false) {
    const result = Object.assign([{ transcript: text }], { isFinal: final });
    this.onresult?.({ results: [result] });
  }
  fail(error: string) {
    this.onerror?.({ error });
    this.end();
  }
  end() {
    if (!this.started) return;
    this.started = false;
    this.onend?.();
  }
  static get last(): FakeRecognition {
    return FakeRecognition.instances.at(-1)!;
  }
}

export function installRecognition(): void {
  FakeRecognition.instances = [];
  (window as unknown as { webkitSpeechRecognition: unknown }).webkitSpeechRecognition =
    FakeRecognition;
}

export function removeRecognition(): void {
  delete (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;
}

export class FakeUtterance {
  voice: { lang: string; name: string } | null = null;
  lang = '';
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  constructor(public text: string) {}
}

export class FakeSynth extends EventTarget {
  voices: Array<{ lang: string; name: string; default?: boolean; localService?: boolean }> = [];
  spoken: FakeUtterance[] = [];
  speaking = false;
  getVoices() {
    return this.voices;
  }
  speak(u: FakeUtterance) {
    this.spoken.push(u);
  }
  cancel() {}
  /** Voices arrive later, as on Chrome for Android. */
  loadVoices(voices: FakeSynth['voices']) {
    this.voices = voices;
    this.dispatchEvent(new Event('voiceschanged'));
  }
}

export function installSynth(): FakeSynth {
  const synth = new FakeSynth();
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
  (globalThis as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance =
    FakeUtterance;
  return synth;
}

export function removeSynth(): void {
  delete (window as unknown as { speechSynthesis?: unknown }).speechSynthesis;
}
