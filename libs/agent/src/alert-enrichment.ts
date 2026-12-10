// zod/v4 (bundled with zod 3.25) for z.toJSONSchema; the rest of the repo uses the v3 API.
import { z } from 'zod/v4';

/**
 * Structured output of the optional alert-enrichment run: for each drop the
 * notification body with its likely cause. The consumer sends the pushes
 * itself; anything missing here falls back to the deterministic text.
 */
export const alertEnrichmentSchema = z.object({
  items: z
    .array(
      z.object({
        key: z.string().describe('The alert key exactly as given, e.g. "drop:NVDA"'),
        body: z
          .string()
          .min(1)
          .max(300)
          .describe(
            'The notification body: one or two short sentences with the move, the threshold and the most likely cause',
          ),
      }),
    )
    .describe('One entry per drop alert; leave out an alert you could not explain'),
});

export type AlertEnrichment = z.infer<typeof alertEnrichmentSchema>;

/** draft-07: the SDK validates with JSON Schema draft-07. */
export const alertEnrichmentJsonSchema = z.toJSONSchema(alertEnrichmentSchema, {
  target: 'draft-7',
}) as Record<string, unknown>;
