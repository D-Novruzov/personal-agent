import { describe, expect, it } from 'vitest';
import { ReauthRequiredError, UpstreamError, upstreamErrorForStatus } from '@agent/core';
import { z } from 'zod';
import { attempt, classifyError, data, fail, ok } from './tool-result';

const text = (r: { content: Array<{ text: string }> }) => r.content[0]!.text;

describe('tool results', () => {
  it('ok() is plain text; data() sets structuredContent', () => {
    expect(ok('done')).toEqual({ content: [{ type: 'text', text: 'done' }] });
    const r = data({ symbol: 'NVDA', changePct: -1.2 });
    expect(r.structuredContent).toEqual({ symbol: 'NVDA', changePct: -1.2 });
    expect(r.isError).toBeUndefined();
  });

  it('fail() is an isError result with category, retryable and next step', () => {
    const r = fail('not_found', 'email m9 not found', { retryable: false, next: 'Search again.' });
    expect(r.isError).toBe(true);
    expect(r.structuredContent).toBeUndefined();
    expect(text(r)).toBe('[not_found] email m9 not found\nretryable: no\nnext: Search again.');
  });

  it.each([
    [new ReauthRequiredError('PERSONAL', 'read'), 'auth', 'no'],
    [Object.assign(new Error('Not Found'), { status: 404 }), 'not_found', 'no'],
    [Object.assign(new Error('Too Many Requests'), { status: 429 }), 'rate_limit', 'yes'],
    [
      Object.assign(new Error('university sending not configured'), {
        name: 'SendingNotConfiguredError',
      }),
      'auth',
      'no',
    ],
    [new Error('ECONNRESET'), 'upstream', 'yes'],
  ])('classifies %s as %s (retryable %s)', (err, category, retryable) => {
    const r = classifyError(err);
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(new RegExp(`^\\[${category}\\]`));
    expect(text(r)).toContain(`retryable: ${retryable}`);
    expect(text(r)).toMatch(/\nnext: .+/);
  });

  it('classifies zod errors as validation', () => {
    const err = z.object({ a: z.string() }).safeParse({}).error!;
    expect(text(classifyError(err))).toMatch(/^\[validation\] a:/);
  });

  it('attempt() never throws', async () => {
    const r = await attempt(async () => {
      throw new Error('boom');
    });
    expect(r.isError).toBe(true);
  });

  it('classifyError uses the category and retryable flag of an UpstreamError', () => {
    const auth = classifyError(upstreamErrorForStatus('Gmail', 401, 'invalid credentials'));
    expect(text(auth)).toMatch(
      /^\[auth\] Gmail HTTP 401: invalid credentials\nretryable: no\nnext: Do not retry/,
    );
    const limited = classifyError(upstreamErrorForStatus('Finnhub', 429));
    expect(text(limited)).toMatch(/^\[rate_limit\].*\nretryable: yes/);
    const bad = classifyError(upstreamErrorForStatus('Finnhub', 400));
    expect(text(bad)).toMatch(
      /^\[upstream\].*\nretryable: no\nnext: Do not retry with the same input/,
    );
    const down = classifyError(
      new UpstreamError('Gmail', 'upstream', true, 'Gmail timed out after 10s'),
    );
    expect(text(down)).toMatch(/retryable: yes\nnext: Retry once/);
  });
});
