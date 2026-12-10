import { PromptLoader, voiceNote } from '@agent/agent';
import type { ChatRequest, ReplyLanguage, VoiceLanguage } from '@agent/contracts';

/**
 * The user turn sent to query(): a dictated message gets the voice-input note
 * (prompts/voice-note.md) naming its dictation language and the answer
 * language. `voiceLanguage` falls back to the setting when the client sent none.
 */
export function chatPrompt(
  req: Pick<ChatRequest, 'message' | 'voiceMode' | 'voiceLanguage'>,
  settings: { replyLanguage: ReplyLanguage; voiceLanguage: VoiceLanguage },
  prompts: PromptLoader = new PromptLoader(),
): string {
  if (!req.voiceMode) return req.message;
  const note = voiceNote(prompts, req.voiceLanguage ?? settings.voiceLanguage, settings.replyLanguage);
  return `${note}\n\n${req.message}`;
}
