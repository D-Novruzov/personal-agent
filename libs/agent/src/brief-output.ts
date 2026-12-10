// zod/v4 (bundled with zod 3.25) for z.toJSONSchema; the rest of the repo uses the v3 API.
import { z } from 'zod/v4';

/**
 * Structured output of a morning-brief run (structured-outputs docs). The SDK
 * validates the final answer against the JSON Schema and re-prompts on
 * mismatch; we parse it again with zod for a typed value.
 */
export const briefOutputSchema = z.object({
  markdown: z
    .string()
    .min(1)
    .describe(
      'The full brief in Markdown: "# Morning brief", then one "## <Topic>" section per topic',
    ),
  flagged: z
    .array(
      z.object({
        topic: z.string().describe('Topic name, e.g. Markets'),
        item: z
          .string()
          .describe(
            'What is flagged: a ticker, an email id, or a deadline/quiz/exam title with its date',
          ),
        reason: z
          .string()
          .describe('One short line (it is shown in the notification): why it needs attention'),
      }),
    )
    .describe(
      "Every item that needs the user's attention, most urgent first (the top items are pushed to the phone): emails needing a reply, deadlines inside the warning window (submissions, registrations, quizzes, exams, midterms, presentations), stocks past their drop threshold. Never the user's own sent mail. Empty on a quiet day",
    ),
});

export type BriefOutput = z.infer<typeof briefOutputSchema>;

/** draft-07: the SDK validates with JSON Schema draft-07. */
export const briefOutputJsonSchema = z.toJSONSchema(briefOutputSchema, {
  target: 'draft-7',
}) as Record<string, unknown>;
