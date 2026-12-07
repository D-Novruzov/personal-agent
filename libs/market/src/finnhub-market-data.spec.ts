import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { UpstreamError } from '@agent/core';
import { FinnhubMarketData } from './finnhub-market-data';

const fixture = (name: string) => readFileSync(join(__dirname, '__fixtures__', name), 'utf8');

type Route = { status: number; file: string } | 'network-error' | 'timeout';

/** Serves recorded Finnhub responses; records every request. No network. */
function fakeFinnhub(route: (url: URL) => Route) {
  const calls: Array<{ url: URL; token: string | null }> = [];
  const fetchFn = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push({ url, token: new Headers(init?.headers).get('x-finnhub-token') });
    const r = route(url);
    if (r === 'network-error') throw new TypeError('fetch failed');
    if (r === 'timeout') throw new DOMException('timed out', 'TimeoutError');
    return new Response(fixture(r.file), { status: r.status });
  }) as typeof fetch;
  return { fetchFn, calls };
}

const ok = (file: string) => () => ({ status: 200, file });

describe('FinnhubMarketData', () => {
  it('getQuote maps c/d/dp/pc and sends the key as a header, not in the URL', async () => {
    const { fetchFn, calls } = fakeFinnhub(ok('quote.NVDA.json'));
    const q = await new FinnhubMarketData('test-key', fetchFn).getQuote('nvda');
    expect(q).toEqual({
      symbol: 'NVDA',
      current: 182.41,
      change: -3.12,
      changePct: -1.6817,
      previousClose: 185.53,
      at: new Date(1796677200 * 1000),
    });
    expect(calls[0]!.url.pathname).toBe('/api/v1/quote');
    expect(calls[0]!.url.searchParams.get('symbol')).toBe('NVDA');
    expect(calls[0]!.token).toBe('test-key');
    expect(calls[0]!.url.search).not.toContain('test-key');
  });

  it('getQuote: an all-zero answer means an unknown symbol', async () => {
    const { fetchFn } = fakeFinnhub(ok('quote.unknown.json'));
    await expect(new FinnhubMarketData('k', fetchFn).getQuote('ZZZZ')).rejects.toMatchObject({
      category: 'not_found',
      retryable: false,
    });
  });

  it('getCompanyNews: newest first, de-duplicated by headline and URL, max 5', async () => {
    const { fetchFn, calls } = fakeFinnhub(ok('company-news.NVDA.json'));
    const news = await new FinnhubMarketData('k', fetchFn).getCompanyNews(
      'NVDA',
      new Date('2026-12-05T10:00:00Z'),
      new Date('2026-12-07T10:00:00Z'),
    );
    expect(calls[0]!.url.searchParams.get('from')).toBe('2026-12-05');
    expect(calls[0]!.url.searchParams.get('to')).toBe('2026-12-07');
    expect(news.map((n) => n.headline)).toEqual([
      'Nvidia unveils new data-center chip',
      'Analysts raise Nvidia price target',
      'Nvidia supplier reports strong quarter',
      'Chip stocks slip as yields rise',
      'Nvidia to present at tech conference',
    ]);
    expect(news[0]).toMatchObject({ symbol: 'NVDA', source: 'Example Wire' });
  });

  it('getEarningsCalendar: one request per symbol, merged and sorted by date', async () => {
    const { fetchFn, calls } = fakeFinnhub((url) => ({
      status: 200,
      file: `earnings.${url.searchParams.get('symbol')}.json`,
    }));
    const events = await new FinnhubMarketData('k', fetchFn).getEarningsCalendar(
      new Date('2026-12-07T00:00:00Z'),
      new Date('2026-12-21T00:00:00Z'),
      ['nvda', 'AAPL', 'NVDA'],
    );
    expect(calls).toHaveLength(2);
    expect(events).toEqual([
      {
        symbol: 'AAPL',
        date: new Date('2026-12-10T00:00:00Z'),
        epsEstimate: 2.35,
        epsActual: null,
      },
      {
        symbol: 'NVDA',
        date: new Date('2026-12-16T00:00:00Z'),
        epsEstimate: 0.84,
        epsActual: null,
      },
    ]);
  });

  it.each([
    [{ status: 401, file: 'error.429.json' } as Route, 'auth', false],
    [{ status: 403, file: 'error.429.json' } as Route, 'upstream', false],
    [{ status: 404, file: 'error.429.json' } as Route, 'not_found', false],
    [{ status: 429, file: 'error.429.json' } as Route, 'rate_limit', true],
    [{ status: 502, file: 'error.429.json' } as Route, 'upstream', true],
    ['network-error' as Route, 'upstream', true],
    ['timeout' as Route, 'upstream', true],
  ])('maps %o to %s (retryable %s)', async (route, category, retryable) => {
    const { fetchFn } = fakeFinnhub(() => route);
    const err = (await new FinnhubMarketData('secret-key', fetchFn)
      .getQuote('NVDA')
      .catch((e: unknown) => e)) as UpstreamError;
    expect(err).toMatchObject({ name: 'UpstreamError', service: 'Finnhub', category, retryable });
    expect(err.message).not.toContain('secret-key');
  });

  it('includes the service error text and the timeout in messages', async () => {
    const limited = fakeFinnhub(() => ({ status: 429, file: 'error.429.json' }));
    await expect(new FinnhubMarketData('k', limited.fetchFn).getQuote('NVDA')).rejects.toThrow(
      'Finnhub HTTP 429: API limit reached. Please try again later.',
    );
    const slow = fakeFinnhub(() => 'timeout');
    await expect(new FinnhubMarketData('k', slow.fetchFn).getQuote('NVDA')).rejects.toThrow(
      'Finnhub timed out after 10s',
    );
  });
});
