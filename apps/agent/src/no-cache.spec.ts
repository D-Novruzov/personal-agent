import { describe, expect, it } from 'vitest';
import { needsNoCache } from './no-cache';

describe('Cache-Control: no-cache for the PWA shell', () => {
  it('the service worker, manifest and index.html', () => {
    for (const url of ['/', '/index.html', '/sw.js', '/manifest.webmanifest', '/sw.js?v=2']) {
      expect(needsNoCache(url, 'application/javascript')).toBe(true);
    }
  });

  it('the SPA fallback (any HTML), but not hashed assets or the API', () => {
    expect(needsNoCache('/brief', 'text/html; charset=UTF-8')).toBe(true);
    expect(needsNoCache('/assets/index-3f2a.js', 'application/javascript')).toBe(false);
    expect(needsNoCache('/api/brief/latest', 'application/json')).toBe(false);
  });
});
