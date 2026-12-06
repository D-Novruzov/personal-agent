/** Context-management budgets (characters). */
export const LIMITS = {
  /** Max email body passed to the model by get_email. */
  emailBody: 2_000,
  /** Max size of any single tool result after the handler (handler-side trim). */
  toolResult: 6_000,
  /** Hard cap enforced by the outputPruner hook on ANY tool result. */
  prunedToolResult: 8_000,
  /** Max list items a tool returns. */
  listItems: 20,
} as const;

/** Truncate to `max` chars, saying how much was dropped. */
export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max)}\n…[truncated ${text.length - max} chars]`;
}

/** Collapse whitespace so trimmed bodies don't waste budget on blank lines. */
export function squash(text: string): string {
  return text
    .replace(/\r/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]+/g, ' ')
    .trim();
}
