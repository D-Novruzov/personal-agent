/**
 * Errors from external HTTP services (Gmail, Finnhub), already classified so
 * the tool layer can turn them into actionable `fail(category, …)` results.
 * Messages never contain credentials or request URLs.
 */
export type UpstreamErrorCategory = 'auth' | 'not_found' | 'rate_limit' | 'upstream';

export class UpstreamError extends Error {
  constructor(
    public readonly service: string,
    public readonly category: UpstreamErrorCategory,
    public readonly retryable: boolean,
    message: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = 'UpstreamError';
  }
}

/** Name check, not instanceof: the class can be loaded twice across packages. */
export function isUpstreamError(err: unknown): err is UpstreamError {
  return err instanceof Error && err.name === 'UpstreamError';
}

/** HTTP status -> category: 401/403 auth, 404 not_found, 429 rate_limit, else upstream. */
export function upstreamErrorForStatus(
  service: string,
  status: number,
  detail?: string,
): UpstreamError {
  const suffix = detail ? `: ${detail.slice(0, 200)}` : '';
  const message = `${service} HTTP ${status}${suffix}`;
  if (status === 401 || status === 403) {
    return new UpstreamError(service, 'auth', false, message, status);
  }
  if (status === 404) return new UpstreamError(service, 'not_found', false, message, status);
  if (status === 429) return new UpstreamError(service, 'rate_limit', true, message, status);
  // 5xx: the service is having trouble, a retry may help. Other 4xx: our request is wrong.
  return new UpstreamError(service, 'upstream', status >= 500, message, status);
}

export const HTTP_TIMEOUT_MS = 10_000;

export interface FetchJsonOptions {
  fetchFn?: typeof fetch;
  timeoutMs?: number;
}

/**
 * GET/POST JSON with a timeout. Non-2xx, timeouts and network failures become
 * {@link UpstreamError}s. The URL is never put into an error message.
 */
export async function fetchJson<T>(
  service: string,
  url: string,
  init: RequestInit = {},
  opts: FetchJsonOptions = {},
): Promise<T> {
  const timeoutMs = opts.timeoutMs ?? HTTP_TIMEOUT_MS;
  let res: Response;
  try {
    res = await (opts.fetchFn ?? fetch)(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    const reason =
      name === 'TimeoutError' || name === 'AbortError'
        ? `timed out after ${timeoutMs / 1000}s`
        : 'network error';
    throw new UpstreamError(service, 'upstream', true, `${service} ${reason}`);
  }
  if (!res.ok) throw upstreamErrorForStatus(service, res.status, await errorDetail(res));
  try {
    return (await res.json()) as T;
  } catch {
    throw new UpstreamError(service, 'upstream', true, `${service} returned invalid JSON`);
  }
}

/** The service's own short error text (Google: error.message, Finnhub: error). */
async function errorDetail(res: Response): Promise<string | undefined> {
  const body = (await res.json().catch(() => null)) as {
    error?: string | { message?: string };
  } | null;
  const e = body?.error;
  return typeof e === 'string' ? e : e?.message;
}
