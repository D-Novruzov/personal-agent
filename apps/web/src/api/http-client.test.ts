import { afterEach, describe, expect, it, vi } from 'vitest';
import { HttpApiClient } from './http-client';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('HttpApiClient', () => {
  it('reports an HTML fallback response as an API configuration error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response('<!doctype html><html></html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        }),
      ),
    );

    await expect(new HttpApiClient().getDeadlines()).rejects.toThrow(
      'API returned text/html instead of JSON. Confirm the agent API is serving /api.',
    );
  });
});
