import { afterEach, describe, expect, it } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { languageOfText, pickVoice, splitIntoSentences, useSpeaker } from './useSpeaker';
import { installSynth, removeSynth } from '../test/speech-fakes';

describe('splitIntoSentences', () => {
  it('splits on sentence-ending punctuation', () => {
    expect(splitIntoSentences('Hello there. How are you? I am fine!')).toEqual([
      'Hello there.',
      'How are you?',
      'I am fine!',
    ]);
  });

  it('keeps a trailing fragment without terminal punctuation', () => {
    expect(splitIntoSentences('First sentence. Second one')).toEqual([
      'First sentence.',
      'Second one',
    ]);
  });

  it('treats newlines as boundaries and drops empties', () => {
    expect(splitIntoSentences('Line one\nLine two\n\n')).toEqual(['Line one', 'Line two']);
  });

  it('returns an empty array for blank input', () => {
    expect(splitIntoSentences('   ')).toEqual([]);
  });
});

const EN = { lang: 'en-US', name: 'English US', localService: true };
const EN_GB = { lang: 'en_GB', name: 'English UK' };
const KA = { lang: 'ka-GE', name: 'Georgian' };

describe('voice selection', () => {
  it('detects the language of a reply from its letters', () => {
    expect(languageOfText('NVDA დაეცა 7%-ით.')).toBe('ka');
    expect(languageOfText('NVDA fell 7%.')).toBe('en');
    expect(languageOfText('7% / 3%')).toBeNull();
  });

  it('picks a voice whose language matches, or none', () => {
    expect(pickVoice([EN_GB, EN, KA], 'ka')).toBe(KA);
    expect(pickVoice([EN_GB, EN], 'en')).toBe(EN);
    expect(pickVoice([EN_GB], 'en')).toBe(EN_GB);
    expect(pickVoice([EN, EN_GB], 'ka')).toBeNull();
  });
});

describe('useSpeaker', () => {
  afterEach(removeSynth);

  it('reads a Georgian reply with a Georgian voice', async () => {
    const synth = installSynth();
    synth.voices = [EN, KA];
    const { result } = renderHook(() => useSpeaker('en'));
    act(() => result.current.speak('გამარჯობა. როგორ ხარ?'));
    await waitFor(() => expect(synth.spoken).toHaveLength(2));
    expect(synth.spoken.map((u) => u.voice?.name)).toEqual(['Georgian', 'Georgian']);
    expect(synth.spoken[0]!.lang).toBe('ka-GE');
    expect(result.current.notice).toBeNull();
  });

  it('no Georgian voice: reads nothing (never with an English voice) and says so', async () => {
    const synth = installSynth();
    synth.voices = [EN, EN_GB];
    const { result } = renderHook(() => useSpeaker('ka'));
    act(() => result.current.speak('გამარჯობა. როგორ ხარ?'));
    await waitFor(() =>
      expect(result.current.notice).toBe('No Georgian voice on this device; reply shown as text'),
    );
    expect(synth.spoken).toEqual([]);
  });

  it('waits for voices that load asynchronously (voiceschanged)', async () => {
    const synth = installSynth();
    const { result } = renderHook(() => useSpeaker('en'));
    act(() => result.current.speak('Hello there.'));
    expect(synth.spoken).toEqual([]);
    act(() => synth.loadVoices([EN]));
    await waitFor(() => expect(synth.spoken.map((u) => u.text)).toEqual(['Hello there.']));
  });

  it('streaming: speaks completed sentences, then the last one when the stream ends', async () => {
    const synth = installSynth();
    synth.voices = [EN];
    const { result } = renderHook(() => useSpeaker('en'));
    act(() => result.current.speakStreaming('First one. Sec'));
    await waitFor(() => expect(synth.spoken.map((u) => u.text)).toEqual(['First one.']));
    act(() => result.current.endStreaming('First one. Second one'));
    await waitFor(() =>
      expect(synth.spoken.map((u) => u.text)).toEqual(['First one.', 'Second one']),
    );
  });
});
