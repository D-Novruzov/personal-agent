import { describe, expect, it } from 'vitest';
import type { Setting, SettingsRepository } from '@agent/core';
import {
  replyLanguageSetting,
  replyLanguagePromptValue,
  scheduledLanguage,
  voiceLanguageSetting,
  voiceNote,
} from './language';
import { PromptLoader } from './prompts';

const prompts = new PromptLoader();

describe('voice note (dictated chat messages)', () => {
  it('Georgian dictation, reply "auto": names the language and asks for Georgian', () => {
    expect(voiceNote(prompts, 'ka-GE', 'auto')).toBe(
      '[voice input, dictated in Georgian (ka-GE); speech recognition may contain mistakes, interpret them sensibly; answer in 1–3 short sentences in Georgian, no Markdown]',
    );
  });

  it('English dictation, reply "auto": answers in English', () => {
    expect(voiceNote(prompts, 'en-US', 'auto')).toContain('dictated in English (en-US)');
    expect(voiceNote(prompts, 'en-US', 'auto')).toContain('sentences in English');
  });

  it('a fixed reply language wins over the dictation language', () => {
    expect(voiceNote(prompts, 'ka-GE', 'en')).toContain('dictated in Georgian (ka-GE)');
    expect(voiceNote(prompts, 'ka-GE', 'en')).toContain('sentences in English');
    expect(voiceNote(prompts, 'en-US', 'ka')).toContain('sentences in Georgian');
  });
});

describe('reply language for prompts', () => {
  it('chat keeps "auto"; scheduled runs have no message to follow, so "auto" is English', () => {
    expect(replyLanguagePromptValue('auto', 'chat')).toBe('auto');
    expect(replyLanguagePromptValue('ka', 'chat')).toBe('Georgian');
    expect(replyLanguagePromptValue('auto', 'scheduled')).toBe('English');
    expect(replyLanguagePromptValue('ka', 'scheduled')).toBe('Georgian');
    expect(scheduledLanguage('en')).toBe('en');
  });
});

describe('language settings', () => {
  const repo = (values: Record<string, unknown>): SettingsRepository => ({
    get: async (key) =>
      key in values ? ({ key, value: values[key], updatedAt: new Date() } as Setting) : null,
    set: async () => {
      throw new Error('read only');
    },
    all: async () => [],
  });

  it('default to reply "auto" and Georgian dictation; invalid values fall back', async () => {
    expect(await replyLanguageSetting(repo({}))).toBe('auto');
    expect(await voiceLanguageSetting(repo({}))).toBe('ka-GE');
    expect(await replyLanguageSetting(repo({ replyLanguage: 'fr' }))).toBe('auto');
    expect(await replyLanguageSetting(repo({ replyLanguage: 'ka' }))).toBe('ka');
    expect(await voiceLanguageSetting(repo({ voiceLanguage: 'en-US' }))).toBe('en-US');
  });
});
