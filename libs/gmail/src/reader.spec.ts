import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { AccountKind, GoogleTokens, TokenPurpose, UpstreamError } from '@agent/core';
import { cut, decodeEntities, GmailRestMailReader, htmlToText, splitAddresses } from './reader';

const fixture = (name: string) =>
  JSON.parse(readFileSync(join(__dirname, '__fixtures__', name), 'utf8')) as unknown;

/** Serves recorded Gmail responses by path; records every request. No network. */
function fakeGmail(overrides: Record<string, { status: number; file: string }> = {}) {
  const calls: Array<{ url: URL; auth: string | null }> = [];
  const fetchFn = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push({ url, auth: new Headers(init?.headers).get('authorization') });
    const id = url.pathname.split('/messages/')[1];
    const route =
      overrides[url.pathname] ??
      (id
        ? { status: 200, file: `message.${id}.${url.searchParams.get('format')}.json` }
        : { status: 200, file: 'messages.list.json' });
    return new Response(JSON.stringify(fixture(route.file)), { status: route.status });
  }) as typeof fetch;
  return { fetchFn, calls };
}

class FakeTokens implements GoogleTokens {
  requested: Array<[AccountKind, TokenPurpose]> = [];
  async getAccessToken(account: AccountKind, purpose: TokenPurpose) {
    this.requested.push([account, purpose]);
    return 'test-access-token';
  }
  isConfigured() {
    return true;
  }
}

describe('GmailRestMailReader.search', () => {
  it('lists, then fetches metadata per message, using READ tokens only', async () => {
    const tokens = new FakeTokens();
    const { fetchFn, calls } = fakeGmail();
    const reader = new GmailRestMailReader(tokens, { fetchFn });

    const found = await reader.search('UNIVERSITY', 'is:unread newer_than:7d', 500);

    expect(calls[0]!.url.searchParams.get('q')).toBe('is:unread newer_than:7d');
    expect(calls[0]!.url.searchParams.get('maxResults')).toBe('50'); // capped at 50
    expect(calls[1]!.url.searchParams.get('format')).toBe('metadata');
    expect(calls[1]!.url.searchParams.getAll('metadataHeaders')).toEqual([
      'From',
      'To',
      'Subject',
      'Date',
    ]);
    expect(calls.every((c) => c.auth === 'Bearer test-access-token')).toBe(true);
    expect(new Set(tokens.requested.map(([, p]) => p))).toEqual(new Set(['read']));

    expect(found).toEqual([
      {
        id: '18c1a',
        threadId: '18c1a',
        from: 'Prof. Anna Lindqvist <lindqvist@uni.example>',
        subject: 'Project report due Friday',
        date: new Date('2026-12-07T08:15:00Z'),
        snippet:
          "Reminder: the Distributed Systems report is due Friday 23:59. Please submit via the portal & don't forget the appendix.",
      },
      expect.objectContaining({
        id: '18c1b',
        threadId: '18c0f',
        // Unparseable Date header -> internalDate.
        date: new Date(1796540000000),
      }),
    ]);
  });
});

describe('GmailRestMailReader.get', () => {
  it('returns the text/plain part, recipients and skips attachments', async () => {
    const { fetchFn, calls } = fakeGmail();
    const m = await new GmailRestMailReader(new FakeTokens(), { fetchFn }).get(
      'UNIVERSITY',
      '18c1a',
    );
    expect(calls[0]!.url.searchParams.get('format')).toBe('full');
    expect(m.to).toEqual(['"Doe, Jane" <student@uni.example>', 'team@uni.example']);
    expect(m.cc).toEqual(['ta@uni.example']);
    expect(m.body).toBe(
      'Hi,\n\nThe Distributed Systems report is due Friday, 11 December, 23:59.\nPlease include the appendix.\n\nBest,\nAnna',
    );
  });

  it('falls back to stripped text/html', async () => {
    const { fetchFn } = fakeGmail();
    const m = await new GmailRestMailReader(new FakeTokens(), { fetchFn }).get(
      'UNIVERSITY',
      '18c1b',
    );
    expect(m.body).toBe('Dear student,\nRegistration closes on 12 December.\nRegards,\nRegistrar');
  });

  it('cuts long bodies at the configured limit and says so', async () => {
    const { fetchFn } = fakeGmail();
    const m = await new GmailRestMailReader(new FakeTokens(), { fetchFn, bodyMaxChars: 20 }).get(
      'UNIVERSITY',
      '18c1a',
    );
    expect(m.body).toMatch(
      /^Hi,\n\nThe Distributed\n…\[body truncated: showing 20 of \d+ characters\]$/,
    );
  });

  it.each([
    ['error.401.json', 401, 'auth', false],
    ['error.404.json', 404, 'not_found', false],
  ])('maps %s to an UpstreamError(%s)', async (file, status, category, retryable) => {
    const path = '/gmail/v1/users/me/messages/missing';
    const { fetchFn } = fakeGmail({ [path]: { status, file } });
    const err = (await new GmailRestMailReader(new FakeTokens(), { fetchFn })
      .get('PERSONAL', 'missing')
      .catch((e: unknown) => e)) as UpstreamError;
    expect(err).toMatchObject({ name: 'UpstreamError', category, retryable, status });
    expect(err.message).not.toContain('test-access-token');
  });
});

describe('helpers', () => {
  it('splitAddresses keeps quoted commas', () => {
    expect(splitAddresses('"A, B" <a@x.io>, c@x.io,  ')).toEqual(['"A, B" <a@x.io>', 'c@x.io']);
  });
  it('decodeEntities handles named and numeric entities', () => {
    expect(decodeEntities('a &amp; b &#39;c&#x27; &unknown;')).toBe("a & b 'c' &unknown;");
  });
  it('htmlToText drops style/script and keeps line breaks', () => {
    expect(htmlToText('<style>x</style><p>a</p><p>b<br>c</p>')).toBe('a\nb\nc');
  });
  it('cut leaves short text alone', () => {
    expect(cut('short', 10)).toBe('short');
  });
});
