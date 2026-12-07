import { describe, expect, it } from 'vitest';
import { isUpstreamError } from '@agent/core';
import type { AccountKind, GoogleTokens, TokenPurpose } from '@agent/core';
import {
  buildMimeMessage,
  encodeHeaderText,
  GmailRestMailSender,
  replySubject,
  rfc2822Date,
} from './sender';

const NOW = new Date('2026-12-07T10:05:09Z');
const SUBJECT = 'Emzo test ✓ ტესტი — გამარჯობა, ეს არის საცდელი წერილი';
const BODY = 'გამარჯობა! ეს არის ტესტი.\nHello, this is a test.';

/** Decodes =?UTF-8?B?…?= words (folded) back to text. */
const decodeWords = (value: string) =>
  value
    .split(/\r\n /)
    .map((w) => {
      const m = /^=\?UTF-8\?B\?(.*)\?=$/.exec(w);
      return m ? Buffer.from(m[1]!, 'base64').toString('utf8') : w;
    })
    .join('');

function parse(raw: string) {
  const [head, body] = raw.split('\r\n\r\n') as [string, string];
  // Unfold continuation lines into their header.
  const headers = new Map<string, string>();
  let last = '';
  for (const line of head.split('\r\n')) {
    if (line.startsWith(' ')) headers.set(last, `${headers.get(last)}\r\n${line}`);
    else {
      const i = line.indexOf(': ');
      last = line.slice(0, i);
      headers.set(last, line.slice(i + 2));
    }
  }
  return { headers, body: Buffer.from(body.replace(/\r\n/g, ''), 'base64').toString('utf8') };
}

describe('RFC 2822 message', () => {
  const raw = buildMimeMessage({
    from: 'me@gmail.com',
    to: ['me@gmail.com', 'b@example.com'],
    cc: ['c@example.com'],
    subject: SUBJECT,
    body: BODY,
    date: NOW,
    messageId: '<id-1@gmail.com>',
  });

  it('has every required header, CRLF line endings and a UTF-8 base64 body', () => {
    const { headers, body } = parse(raw);
    expect(headers.get('From')).toBe('me@gmail.com');
    expect(headers.get('To')).toBe('me@gmail.com, b@example.com');
    expect(headers.get('Cc')).toBe('c@example.com');
    expect(headers.get('Date')).toBe('Mon, 07 Dec 2026 10:05:09 +0000');
    expect(headers.get('Message-ID')).toBe('<id-1@gmail.com>');
    expect(headers.get('MIME-Version')).toBe('1.0');
    expect(headers.get('Content-Type')).toBe('text/plain; charset=UTF-8');
    expect(headers.get('Content-Transfer-Encoding')).toBe('base64');
    expect(body).toBe(BODY.replace(/\n/g, '\r\n'));
    expect(raw).not.toMatch(/[^\r]\n/);
  });

  it('encodes a Georgian subject as RFC 2047 encoded-words of at most 75 characters', () => {
    const subject = parse(raw).headers.get('Subject')!;
    const words = subject.split('\r\n ');
    expect(words.length).toBeGreaterThan(1);
    for (const w of words) {
      expect(w).toMatch(/^=\?UTF-8\?B\?[A-Za-z0-9+/=]+\?=$/);
      expect(w.length).toBeLessThanOrEqual(75);
    }
    expect(decodeWords(subject)).toBe(SUBJECT);
    // Only 7-bit characters in the whole header block.
    expect(raw.split('\r\n\r\n')[0]).toMatch(/^[\x00-\x7f]*$/);
  });

  it('leaves ASCII subjects alone, flattens newlines and prefixes replies once', () => {
    expect(encodeHeaderText('Quiz 10')).toBe('Quiz 10');
    expect(encodeHeaderText('a\r\nBcc: x@evil.example')).toBe('a Bcc: x@evil.example');
    expect(replySubject('Quiz 10')).toBe('Re: Quiz 10');
    expect(replySubject('RE: Quiz 10')).toBe('RE: Quiz 10');
    expect(rfc2822Date(new Date('2026-01-05T03:04:05Z'))).toBe('Mon, 05 Jan 2026 03:04:05 +0000');
  });

  it('rejects header injection through an address', () => {
    expect(() =>
      buildMimeMessage({
        from: 'me@gmail.com',
        to: ['a@example.com\r\nBcc: x@evil.example'],
        cc: [],
        subject: 's',
        body: 'b',
        date: NOW,
        messageId: '<x@y>',
      }),
    ).toThrow(/invalid To header/);
  });
});

class FakeTokens implements GoogleTokens {
  requested: Array<[AccountKind, TokenPurpose]> = [];
  constructor(private readonly send: Record<AccountKind, boolean> = { PERSONAL: true, UNIVERSITY: false }) {}
  async getAccessToken(account: AccountKind, purpose: TokenPurpose) {
    this.requested.push([account, purpose]);
    return `token-${purpose}`;
  }
  isConfigured(account: AccountKind, purpose: TokenPurpose) {
    return purpose === 'read' || this.send[account];
  }
}

interface Call {
  url: URL;
  method: string;
  auth: string;
  body?: { raw: string; threadId?: string };
}

function fakeGmail(sendStatus = 200) {
  const calls: Call[] = [];
  const fetchFn = (async (input: unknown, init?: RequestInit) => {
    const url = new URL(String(input));
    const headers = init?.headers as Record<string, string>;
    calls.push({
      url,
      method: init?.method ?? 'GET',
      auth: headers.authorization ?? '',
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    if (url.pathname.endsWith('/profile')) {
      return Response.json({ emailAddress: 'me@gmail.com' });
    }
    if (url.pathname.includes('/threads/')) {
      return Response.json({
        messages: [
          { payload: { headers: [{ name: 'Message-Id', value: '<first@mail.example>' }] } },
          {
            payload: {
              headers: [
                { name: 'Message-ID', value: '<second@mail.example>' },
                { name: 'References', value: '<first@mail.example>' },
              ],
            },
          },
        ],
      });
    }
    if (sendStatus !== 200) {
      return Response.json({ error: { message: 'nope' } }, { status: sendStatus });
    }
    return Response.json({ id: 'msg-123', threadId: 'thr-1' });
  }) as typeof fetch;
  return { calls, fetchFn };
}

const rawOf = (call: Call) => Buffer.from(call.body!.raw, 'base64url').toString('utf8');

describe('GmailRestMailSender', () => {
  it('sends with the SEND grant, From = the account address, and returns the Gmail id', async () => {
    const tokens = new FakeTokens();
    const { calls, fetchFn } = fakeGmail();
    const sender = new GmailRestMailSender(tokens, { fetchFn, now: () => NOW });
    const out = await sender.send('PERSONAL', { to: ['me@gmail.com'], subject: SUBJECT, body: BODY });
    expect(out).toEqual({ id: 'msg-123' });

    const send = calls.find((c) => c.url.pathname.endsWith('/messages/send'))!;
    expect(send.method).toBe('POST');
    expect(send.auth).toBe('Bearer token-send');
    expect(send.body!.threadId).toBeUndefined();
    const { headers } = parse(rawOf(send));
    expect(headers.get('From')).toBe('me@gmail.com');
    expect(decodeWords(headers.get('Subject')!)).toBe(SUBJECT);
    expect(headers.has('In-Reply-To')).toBe(false);
    // The profile lookup uses the READ grant.
    expect(calls.find((c) => c.url.pathname.endsWith('/profile'))!.auth).toBe('Bearer token-read');
  });

  it('replies: In-Reply-To/References from the last message, "Re: " prefix, threadId', async () => {
    const { calls, fetchFn } = fakeGmail();
    const sender = new GmailRestMailSender(new FakeTokens(), { fetchFn, now: () => NOW });
    await sender.send('PERSONAL', {
      to: ['prof@uni.example.edu'],
      subject: 'Quiz 10',
      body: 'Thanks!',
      replyThreadId: 'thr-1',
    });
    const thread = calls.find((c) => c.url.pathname.includes('/threads/'))!;
    expect(thread.url.searchParams.get('format')).toBe('metadata');
    const send = calls.find((c) => c.url.pathname.endsWith('/messages/send'))!;
    expect(send.body!.threadId).toBe('thr-1');
    const { headers } = parse(rawOf(send));
    expect(headers.get('Subject')).toBe('Re: Quiz 10');
    expect(headers.get('In-Reply-To')).toBe('<second@mail.example>');
    expect(headers.get('References')).toBe('<first@mail.example> <second@mail.example>');
  });

  it('an account without a send grant fails clearly and calls nothing', async () => {
    const { calls, fetchFn } = fakeGmail();
    const sender = new GmailRestMailSender(new FakeTokens(), { fetchFn });
    expect(sender.canSend('UNIVERSITY')).toBe(false);
    await expect(
      sender.send('UNIVERSITY', { to: ['a@example.com'], subject: 's', body: 'b' }),
    ).rejects.toThrow('university sending not configured');
    expect(calls).toEqual([]);
  });

  it.each([
    [401, 'auth', false],
    [403, 'auth', false],
    [429, 'rate_limit', true],
    [503, 'upstream', true],
  ])('Gmail %i -> %s', async (status, category, retryable) => {
    const { fetchFn } = fakeGmail(status);
    const sender = new GmailRestMailSender(new FakeTokens(), { fetchFn });
    const err = await sender
      .send('PERSONAL', { to: ['a@example.com'], subject: 's', body: 'b' })
      .catch((e: unknown) => e);
    expect(isUpstreamError(err)).toBe(true);
    expect(err).toMatchObject({ category, retryable, status });
  });
});
