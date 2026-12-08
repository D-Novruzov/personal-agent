import { Injectable } from '@nestjs/common';
import { fetchJson, type FetchJsonOptions } from '@agent/core';
import type {
  AccountKind,
  GoogleTokens,
  MailMessage,
  MailMessageSummary,
  MailReader,
} from '@agent/core';

const API = 'https://gmail.googleapis.com/gmail/v1/users/me/messages';
const SERVICE = 'Gmail';
export const DEFAULT_BODY_MAX_CHARS = 4_000;
const SEARCH_MAX = 50;
const METADATA_CONCURRENCY = 5;

export interface GmailReaderOptions {
  /** Body characters returned by get(); longer bodies are cut and marked. */
  bodyMaxChars?: number;
  fetchFn?: typeof fetch;
}

// --- Gmail API shapes (only the fields we read) ---------------------------------
interface Header {
  name: string;
  value: string;
}
interface Part {
  mimeType?: string;
  filename?: string;
  headers?: Header[];
  body?: { data?: string; size?: number; attachmentId?: string };
  parts?: Part[];
}
interface GmailMessage {
  id: string;
  threadId: string;
  snippet?: string;
  internalDate?: string;
  payload?: Part;
}
interface ListResponse {
  messages?: Array<{ id: string; threadId: string }>;
}

/**
 * MAIL_READER adapter over the Gmail REST API, using READ-scope access tokens
 * from GOOGLE_TOKENS. Returns only the fields the agent needs.
 */
@Injectable()
export class GmailRestMailReader implements MailReader {
  private readonly bodyMaxChars: number;
  private readonly http: FetchJsonOptions;

  constructor(
    private readonly tokens: GoogleTokens,
    opts: GmailReaderOptions = {},
  ) {
    this.bodyMaxChars = opts.bodyMaxChars ?? DEFAULT_BODY_MAX_CHARS;
    this.http = { fetchFn: opts.fetchFn };
  }

  async search(
    account: AccountKind,
    query: string,
    max = SEARCH_MAX,
  ): Promise<MailMessageSummary[]> {
    const limit = Math.min(Math.max(1, max), SEARCH_MAX);
    const params = new URLSearchParams({ q: query, maxResults: String(limit) });
    const list = await this.request<ListResponse>(account, `${API}?${params}`);
    const ids = (list.messages ?? []).slice(0, limit);

    const meta = new URLSearchParams({ format: 'metadata' });
    for (const h of ['From', 'To', 'Subject', 'Date']) meta.append('metadataHeaders', h);
    // A few at a time: 50 parallel requests trip Gmail's per-user rate limit.
    const messages: GmailMessage[] = [];
    for (let i = 0; i < ids.length; i += METADATA_CONCURRENCY) {
      const batch = ids.slice(i, i + METADATA_CONCURRENCY);
      messages.push(
        ...(await Promise.all(
          batch.map((m) =>
            this.request<GmailMessage>(account, `${API}/${encodeURIComponent(m.id)}?${meta}`),
          ),
        )),
      );
    }
    return messages.map(summary);
  }

  async get(account: AccountKind, id: string): Promise<MailMessage> {
    const m = await this.request<GmailMessage>(
      account,
      `${API}/${encodeURIComponent(id)}?format=full`,
    );
    const headers = m.payload?.headers ?? [];
    return {
      ...summary(m),
      to: splitAddresses(header(headers, 'To')),
      cc: splitAddresses(header(headers, 'Cc')),
      body: cut(extractBody(m.payload), this.bodyMaxChars),
    };
  }

  private async request<T>(account: AccountKind, url: string): Promise<T> {
    const token = await this.tokens.getAccessToken(account, 'read');
    return fetchJson<T>(SERVICE, url, { headers: { authorization: `Bearer ${token}` } }, this.http);
  }
}

// --- helpers (exported for tests) -------------------------------------------------

function header(headers: Header[], name: string): string {
  const lower = name.toLowerCase();
  return headers.find((h) => h.name.toLowerCase() === lower)?.value ?? '';
}

function summary(m: GmailMessage): MailMessageSummary {
  const headers = m.payload?.headers ?? [];
  const dateHeader = header(headers, 'Date');
  const parsed = dateHeader ? new Date(dateHeader) : new Date(NaN);
  const date = Number.isNaN(parsed.getTime()) ? new Date(Number(m.internalDate ?? 0)) : parsed;
  return {
    id: m.id,
    threadId: m.threadId,
    from: header(headers, 'From'),
    subject: header(headers, 'Subject'),
    date,
    snippet: decodeEntities(m.snippet ?? ''),
  };
}

/** Splits an address header on commas outside quotes and angle brackets. */
export function splitAddresses(value: string): string[] {
  const out: string[] = [];
  let current = '';
  let quoted = false;
  let angle = false;
  for (const ch of value) {
    if (ch === '"') quoted = !quoted;
    else if (ch === '<') angle = true;
    else if (ch === '>') angle = false;
    if (ch === ',' && !quoted && !angle) {
      if (current.trim()) out.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) out.push(current.trim());
  return out;
}

/** text/plain if there is one, else text/html stripped to text. Attachments are ignored. */
export function extractBody(payload: Part | undefined): string {
  if (!payload) return '';
  const plain = findPart(payload, 'text/plain');
  if (plain) return decodeBase64Url(plain.body!.data!);
  const html = findPart(payload, 'text/html');
  return html ? htmlToText(decodeBase64Url(html.body!.data!)) : '';
}

function findPart(part: Part, mimeType: string): Part | undefined {
  if (part.mimeType === mimeType && !part.filename && part.body?.data) return part;
  for (const child of part.parts ?? []) {
    const found = findPart(child, mimeType);
    if (found) return found;
  }
  return undefined;
}

function decodeBase64Url(data: string): string {
  return Buffer.from(data, 'base64url').toString('utf8');
}

export function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
      .replace(/<[^>]+>/g, ''),
  )
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

export function decodeEntities(text: string): string {
  return text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, code: string) => {
    if (code[0] === '#') {
      const n =
        code[1]?.toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[code.toLowerCase()] ?? m;
  });
}

/** Cuts the body and says so, so the agent knows it did not see everything. */
export function cut(body: string, max: number): string {
  if (body.length <= max) return body;
  return `${body.slice(0, max)}\n…[body truncated: showing ${max} of ${body.length} characters]`;
}
