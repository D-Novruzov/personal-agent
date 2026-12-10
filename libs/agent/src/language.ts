import {
  replyLanguageSchema,
  voiceLanguageSchema,
  type ReplyLanguage,
  type VoiceLanguage,
} from '@agent/contracts';
import type { SettingsRepository } from '@agent/core';
import type { PromptLoader } from './prompts';
import { SETTING_KEYS } from './tools/deps';

/** A concrete language the user reads: English or Georgian. */
export type Language = 'en' | 'ka';

export const DEFAULT_REPLY_LANGUAGE: ReplyLanguage = 'auto';
export const DEFAULT_VOICE_LANGUAGE: VoiceLanguage = 'ka-GE';

/** Language names as the prompts use them. */
export const LANGUAGE_NAMES: Readonly<Record<Language, string>> = {
  en: 'English',
  ka: 'Georgian',
};

export const languageOfVoice = (v: VoiceLanguage): Language => (v === 'ka-GE' ? 'ka' : 'en');

/**
 * The language of scheduled runs (brief, notifications): there is no user
 * message to follow, so "auto" means English.
 */
export const scheduledLanguage = (reply: ReplyLanguage): Language => (reply === 'ka' ? 'ka' : 'en');

/** Settings.replyLanguage, or the default ("auto") when unset or invalid. */
export async function replyLanguageSetting(settings: SettingsRepository): Promise<ReplyLanguage> {
  const parsed = replyLanguageSchema.safeParse((await settings.get(SETTING_KEYS.replyLanguage))?.value);
  return parsed.success ? parsed.data : DEFAULT_REPLY_LANGUAGE;
}

/** Settings.voiceLanguage, or the default (ka-GE) when unset or invalid. */
export async function voiceLanguageSetting(settings: SettingsRepository): Promise<VoiceLanguage> {
  const parsed = voiceLanguageSchema.safeParse((await settings.get(SETTING_KEYS.voiceLanguage))?.value);
  return parsed.success ? parsed.data : DEFAULT_VOICE_LANGUAGE;
}

/** {{replyLanguage}} in the system prompts: "auto", "English" or "Georgian". */
export const replyLanguagePromptValue = (reply: ReplyLanguage, mode: 'chat' | 'scheduled'): string =>
  mode === 'scheduled'
    ? LANGUAGE_NAMES[scheduledLanguage(reply)]
    : reply === 'auto'
      ? 'auto'
      : LANGUAGE_NAMES[reply];

/**
 * The note put before a dictated chat message (prompts/voice-note.md): which
 * language it was dictated in, that recognition may be wrong, and which
 * language to answer in — the dictation language for "auto", else the setting.
 */
export function voiceNote(
  prompts: PromptLoader,
  voiceLanguage: VoiceLanguage,
  reply: ReplyLanguage,
): string {
  const dictated = languageOfVoice(voiceLanguage);
  const answer = reply === 'auto' ? dictated : reply;
  return prompts.render('voice-note.md', {
    dictationLanguage: LANGUAGE_NAMES[dictated],
    languageTag: voiceLanguage,
    answerLanguage: LANGUAGE_NAMES[answer],
  });
}
