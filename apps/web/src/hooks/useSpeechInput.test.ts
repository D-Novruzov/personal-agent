import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { speechErrorText, useSpeechInput } from './useSpeechInput';
import { FakeRecognition, installRecognition, removeRecognition } from '../test/speech-fakes';

beforeEach(installRecognition);
afterEach(removeRecognition);

describe('useSpeechInput', () => {
  it('recognizes in the configured language, not navigator.language', () => {
    Object.defineProperty(navigator, 'language', { value: 'en-US', configurable: true });
    const { result } = renderHook(() => useSpeechInput('ka-GE', () => {}));
    act(() => result.current.start());
    expect(FakeRecognition.last.lang).toBe('ka-GE');
    expect(FakeRecognition.last.interimResults).toBe(true);
    expect(result.current.listening).toBe(true);
  });

  it('hands interim and final text to the caller and never sends anything itself', () => {
    const heard: Array<[string, boolean]> = [];
    const { result } = renderHook(() => useSpeechInput('ka-GE', (t, f) => heard.push([t, f])));
    act(() => result.current.start());
    act(() => FakeRecognition.last.say('გამარ'));
    act(() => FakeRecognition.last.say('გამარჯობა', true));
    act(() => FakeRecognition.last.end());
    expect(heard).toEqual([
      ['გამარ', false],
      ['გამარჯობა', true],
    ]);
    expect(result.current.listening).toBe(false);
  });

  it('shows recognition errors as text', () => {
    const { result } = renderHook(() => useSpeechInput('ka-GE', () => {}));
    act(() => result.current.start());
    act(() => FakeRecognition.last.fail('not-allowed'));
    expect(result.current.error).toBe('Allow the microphone for this site in Chrome settings');
    expect(result.current.listening).toBe(false);
  });

  it('maps every documented error', () => {
    expect(speechErrorText('no-speech', 'ka-GE')).toMatch(/Didn't hear anything/);
    expect(speechErrorText('network', 'ka-GE')).toMatch(/network connection/);
    expect(speechErrorText('language-not-supported', 'ka-GE')).toBe(
      "Georgian speech recognition isn't available on this device.",
    );
    expect(speechErrorText('service-not-allowed', 'en-US')).toMatch(/Allow the microphone/);
    expect(speechErrorText('aborted', 'en-US')).toBeNull();
  });
});
