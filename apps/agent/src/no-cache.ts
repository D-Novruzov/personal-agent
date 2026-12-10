import type { FastifyInstance } from 'fastify';

/** Files that must be revalidated on every load, or a deployed fix never reaches the phone. */
const SHELL = new Set(['/', '/index.html', '/sw.js', '/manifest.webmanifest', '/registerSW.js']);

/**
 * Whether a response is part of the PWA shell: the service worker, the
 * manifest and index.html (also when served as the SPA fallback for a route
 * like /brief). Hashed assets under /assets keep their normal caching.
 */
export function needsNoCache(url: string, contentType: string | undefined): boolean {
  const path = url.split('?')[0] ?? url;
  if (path.startsWith('/api/')) return false;
  return SHELL.has(path) || (contentType ?? '').toLowerCase().startsWith('text/html');
}

/** Cache-Control: no-cache on the PWA shell (onSend, so the SPA fallback is covered too). */
export function registerNoCache(fastify: FastifyInstance): void {
  fastify.addHook('onSend', async (req, reply, payload) => {
    const type = reply.getHeader('content-type');
    if (needsNoCache(req.url, typeof type === 'string' ? type : undefined)) {
      reply.header('cache-control', 'no-cache');
    }
    return payload;
  });
}
