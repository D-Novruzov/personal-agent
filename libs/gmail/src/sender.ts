import { randomUUID } from 'node:crypto';
import { fetchJson, type FetchJsonOptions } from '@agent/core';
import type { AccountKind, GoogleTokens, MailSender, OutboundEmail, TokenPurpose } from '@agent/core';

const API = 'https://gmail.googleapis.com/gmail/v1/users/me';
const SERVICE = 'Gmail';

export interface GmailSenderOptions {
  fetchFn?: typeof fetch;
  /** Clock for the Date header (tests). */
  now?: () => Date;
}

/** send_email for an account without a send grant (GMAIL_<ACCOUNT>_SEND_REFRESH_TOKEN). */
export class SendingNotConfiguredError extends Error {
  constructor(public readonly account: AccountKind) {
    super(`${account.toLowerCase()} sending not configured`);
    this.name = 'SendingNotConfiguredError';
  }
}

interface Header {
  name: string;
  value: string;
}
interface ThreadResponse {
  messages?: Array<{ payload?: { headers?: Header[] } }>;
}

/**
 * MAIL_SENDER adapter over the Gmail REST API (users.messages.send).
 *
 * - The send itself uses the account's SEND grant; the sender address
 *   (users.getProfile) and the reply headers (users.threads.get, metadata only)
 *   use its READ grant, because a send-only token may not read anything.
 * - Only reachable through the `send_email` tool in `execute-action` mode,
 *   after the sendGuard hook matched the call to the APPROVED action row and
 *   claimed it (APPROVED -> SENDING). ESLint forbids apps/scheduler from importing it.
 * - Errors are UpstreamErrors (401/403 auth, 429 rate_limit, 5xx upstream);
 *   message bodies and tokens never appear in them.
 */
export class GmailRestMailSender implements MailSender {
  private readonly http: FetchJsonOptions;
  private readonly now: () => Date;
  private readonly addresses = new Map<AccountKind, Promise<string>>();

  constructor(
    private readonly tokens: GoogleTokens,
    opts: GmailSenderOptions = {},
  ) {
    this.http = { fetchFn: opts.fetchFn, timeoutMs: 20_000 };
    this.now = opts.now ?? (() => new Date());
  }

  canSend(account: AccountKind): boolean {
    return this.tokens.isConfigured(account, 'send');
  }

  async send(account: AccountKind, message: OutboundEmail): Promise<{ id: string }> {
    if (!this.canSend(account)) throw new SendingNotConfiguredError(account);

    const from = await this.address(account);
    const reply = message.replyThreadId
      ? await this.replyHeaders(account, message.replyThreadId)
      : undefined;
    const raw = buildMimeMessage({
      from,
      to: message.to,
      cc: message.cc ?? [],
      subject: reply ? replySubject(message.subject) : message.subject,
      body: message.body,
      date: this.now(),
      messageId: newMessageId(from),
      inReplyTo: reply?.inReplyTo,
      references: reply?.references,
    });

    const sent = await this.request<{ id: string }>(account, 'send', `${API}/messages/send`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        raw: Buffer.from(raw, 'utf8').toString('base64url'),
        ...(message.replyThreadId ? { threadId: message.replyThreadId } : {}),
      }),
    });
    return { id: sent.id };
  }

  /** The account's own address (cached; a failed lookup is retried next time). */
  private address(account: AccountKind): Promise<string> {
    let pending = this.addresses.get(account);
    if (!pending) {
      pending = this.request<{ emailAddress: string }>(account, 'read', `${API}/profile`).then(
        (p) => p.emailAddress,
      );
      this.addresses.set(account, pending);
      pending.catch(() => this.addresses.delete(account));
    }
    return pending;
  }

  /** In-Reply-To / References from the thread's last message. */
  private async replyHeaders(
    account: AccountKind,
    threadId: string,
  ): Promise<{ inReplyTo?: string; references?: string }> {
    const params = new URLSearchParams({ format: 'metadata' });
    for (const h of ['Message-ID', 'References']) params.append('metadataHeaders', h);
    const thread = await this.request<ThreadResponse>(
      account,
      'read',
      `${API}/threads/${encodeURIComponent(threadId)}?${params}`,
    );
    const last = thread.messages?.at(-1);
    const headers = last?.payload?.headers ?? [];
    const messageId = header(headers, 'Message-ID');
    if (!messageId) return {};
    const previous = header(headers, 'References');
    return {
      inReplyTo: messageId,
      references: previous ? `${previous} ${messageId}` : messageId,
    };
  }

  private async request<T>(
    account: AccountKind,
    purpose: TokenPurpose,
    url: string,
    init: RequestInit = {},
  ): Promise<T> {
    const token = await this.tokens.getAccessToken(account, purpose);
    return fetchJson<T>(
      SERVICE,
      url,
      { ...init, headers: { ...(init.headers as Record<string, string>), authorization: `Bearer ${token}` } },
      this.http,
    );
  }
}

// --- RFC 2822 / RFC 2047 (exported for tests) --------------------------------------

export interface MimeMessage {
  from: string;
  to: string[];
  cc: string[];
  subject: string;
  /** Plain text. */
  body: string;
  date: Date;
  messageId: string;
  inReplyTo?: string;
  references?: string;
}

const CRLF = '\r\n';

/** A plain-text, UTF-8, base64-encoded RFC 2822 message with CRLF line endings. */
export function buildMimeMessage(m: MimeMessage): string {
  const headers: Array<[string, string]> = [
    ['From', m.from],
    ['To', m.to.join(', ')],
    ...(m.cc.length ? ([['Cc', m.cc.join(', ')]] as Array<[string, string]>) : []),
    ['Subject', encodeHeaderText(m.subject)],
    ['Date', rfc2822Date(m.date)],
    ['Message-ID', m.messageId],
    ...(m.inReplyTo ? ([['In-Reply-To', m.inReplyTo]] as Array<[string, string]>) : []),
    ...(m.references ? ([['References', m.references]] as Array<[string, string]>) : []),
    ['MIME-Version', '1.0'],
    ['Content-Type', 'text/plain; charset=UTF-8'],
    ['Content-Transfer-Encoding', 'base64'],
  ];
  for (const [name, value] of headers) {
    // Addresses and ids are validated upstream; this makes header injection impossible.
    if (/[\r\n]/.test(value.replace(/\r\n /g, ''))) throw new Error(`invalid ${name} header`);
  }
  const body = Buffer.from(m.body.replace(/\r?\n/g, CRLF), 'utf8')
    .toString('base64')
    .replace(/.{76}/g, `$&${CRLF}`)
    .replace(/\r\n$/, '');
  return `${headers.map(([n, v]) => `${n}: ${v}`).join(CRLF)}${CRLF}${CRLF}${body}${CRLF}`;
}

/**
 * Header text: printable ASCII stays as is; anything else (e.g. Georgian)
 * becomes RFC 2047 encoded-words (=?UTF-8?B?…?=), each at most 75 characters,
 * folded onto continuation lines and never splitting a character.
 */
export function encodeHeaderText(text: string): string {
  const flat = text.replace(/[\r\n]+/g, ' ');
  if (/^[\x20-\x7e]*$/.test(flat) && flat.length <= 900) return flat;
  const MAX_BYTES = 45; // 45 bytes -> 60 base64 chars + 12 = 72 per word
  const words: string[] = [];
  let chunk = '';
  for (const ch of flat) {
    if (chunk && Buffer.byteLength(chunk + ch, 'utf8') > MAX_BYTES) {
      words.push(chunk);
      chunk = '';
    }
    chunk += ch;
  }
  if (chunk) words.push(chunk);
  return words
    .map((w) => `=?UTF-8?B?${Buffer.from(w, 'utf8').toString('base64')}?=`)
    .join(`${CRLF} `);
}

/** "Re: " unless the subject already starts with it (any case). */
export function replySubject(subject: string): string {
  return /^re:/i.test(subject.trim()) ? subject : `Re: ${subject}`;
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n: number) => String(n).padStart(2, '0');

/** E.g. "Mon, 07 Dec 2026 10:05:00 +0000". */
export function rfc2822Date(d: Date): string {
  return (
    `${DAYS[d.getUTCDay()]}, ${pad(d.getUTCDate())} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()} ` +
    `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())} +0000`
  );
}

export function newMessageId(from: string): string {
  const domain = from.split('@')[1] ?? 'localhost';
  return `<${randomUUID()}@${domain}>`;
}

function header(headers: Header[], name: string): string {
  const lower = name.toLowerCase();
  return headers.find((h) => h.name.toLowerCase() === lower)?.value ?? '';
}
