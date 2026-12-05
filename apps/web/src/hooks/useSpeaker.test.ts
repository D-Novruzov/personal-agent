import { describe, expect, it } from 'vitest';
import { splitIntoSentences } from './useSpeaker';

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
