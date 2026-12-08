import { isReauthRequired, isUpstreamError } from '@agent/core';
import { ZodError } from 'zod';
import { LIMITS, truncate } from './text';

/** The MCP CallToolResult shape our handlers return (index signature as in MCP's type). */
export type ToolResult = {
  [key: string]: unknown;
  content: Array<{ type: 'text'; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
};

/** Plain-text success (confirmations, short answers). */
export function ok(text: string): ToolResult {
  return { content: [{ type: 'text', text: truncate(text, LIMITS.toolResult) }] };
}

/**
 * Data success. Per the custom-tools docs, when structuredContent is set Claude
 * receives the JSON and NOT the text blocks — so `structured` must carry
 * everything the agent needs. The text block is a fallback for other clients.
 */
export function data(
  structured: Record<string, unknown>,
  maxChars: number = LIMITS.toolResult,
): ToolResult {
  const json = JSON.stringify(structured);
  return {
    content: [{ type: 'text', text: truncate(json, maxChars) }],
    structuredContent: structured,
  };
}

export type ErrorCategory = 'auth' | 'not_found' | 'rate_limit' | 'validation' | 'upstream';

export interface FailOptions {
  retryable: boolean;
  /** What the agent should do next, phrased as an instruction. */
  next: string;
}

/**
 * Expected failure. Never thrown: returned as `isError: true` with a message
 * the agent can act on — category, whether retrying helps, and the next step.
 */
export function fail(category: ErrorCategory, message: string, opts: FailOptions): ToolResult {
  const text = [
    `[${category}] ${message}`,
    `retryable: ${opts.retryable ? 'yes' : 'no'}`,
    `next: ${opts.next}`,
  ].join('\n');
  return { content: [{ type: 'text', text: truncate(text, 1_000) }], isError: true };
}

const NEXT: Record<Exclude<ErrorCategory, 'validation'>, (retryable: boolean) => string> = {
  auth: () =>
    'Do not retry. Tell the user this source rejected the credentials and needs re-authorisation.',
  not_found: () =>
    'Check the id/symbol (search again to get a valid one) or tell the user it does not exist.',
  rate_limit: () =>
    'Wait and retry once later in this run; if it fails again, skip this item and mention it.',
  upstream: (retryable) =>
    retryable
      ? 'Retry once. If it fails again, skip this item and mention the failure in one line.'
      : 'Do not retry with the same input. Skip this item and mention the failure in one line.',
};

/** Maps an unexpected exception from a port/adapter onto an actionable failure. */
export function classifyError(err: unknown): ToolResult {
  if (isReauthRequired(err)) {
    return fail('auth', err.message, {
      retryable: false,
      next: 'Do not retry. The user has been notified to re-authorise; tell them this source is unavailable until then.',
    });
  }
  if (err instanceof ZodError) {
    return fail(
      'validation',
      err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      {
        retryable: true,
        next: 'Fix the arguments as described and call the tool again.',
      },
    );
  }
  if (isUpstreamError(err)) {
    return fail(err.category, err.message, {
      retryable: err.retryable,
      next: NEXT[err.category](err.retryable),
    });
  }
  const message = err instanceof Error ? err.message : String(err);
  const status = (err as { status?: number } | null)?.status;
  if (status === 404 || /not found/i.test(message)) {
    return fail('not_found', message, {
      retryable: false,
      next: 'Check the id/symbol (search again to get a valid one) or tell the user it does not exist.',
    });
  }
  if (status === 429 || /rate.?limit|too many requests/i.test(message)) {
    return fail('rate_limit', message, {
      retryable: true,
      next: 'Wait and retry once later in this run; if it fails again, skip this item and mention it.',
    });
  }
  if (err instanceof Error && err.name === 'SendingNotConfiguredError') {
    return fail('auth', message, {
      retryable: false,
      next: 'Do not retry. Tell the user sending from this account is not set up.',
    });
  }
  return fail('upstream', message, {
    retryable: true,
    next: 'Retry once. If it fails again, skip this item and mention the failure in one line.',
  });
}

/** Runs a port call; unexpected exceptions become classified failures. */
export async function attempt(fn: () => Promise<ToolResult>): Promise<ToolResult> {
  try {
    return await fn();
  } catch (err) {
    return classifyError(err);
  }
}
