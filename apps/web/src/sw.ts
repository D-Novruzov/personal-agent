/// <reference lib="webworker" />
import { precacheAndRoute, createHandlerBoundToURL } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
// The SW build has no path aliases; import the dependency-free identity file directly.
import { AGENT_NAME } from '../../../libs/contracts/src/identity';

// Hand-written service worker (vite-plugin-pwa injectManifest strategy).
//
// Caching policy: ONLY the app shell (build assets injected below) is
// precached. We deliberately never cache /api responses — those are dynamic
// and often user-specific. The navigation fallback is also denied for /api so
// API 404s surface as real errors rather than the SPA HTML.

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>;
};

precacheAndRoute(self.__WB_MANIFEST);

// SPA fallback: serve index.html for navigations, except /api and SW assets.
const handler = createHandlerBoundToURL('index.html');
registerRoute(
  new NavigationRoute(handler, {
    denylist: [/^\/api\//, /^\/sw\.js$/, /^\/workbox-/],
  }),
);

// Take control immediately on update so push works without a reload.
self.addEventListener('install', () => {
  void self.skipWaiting();
});
self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// ---- Web Push --------------------------------------------------------------

type PushPayload = {
  title?: string;
  body?: string;
  screen?: 'dashboard' | 'brief' | 'approvals' | 'deadlines';
};

self.addEventListener('push', (event) => {
  let payload: PushPayload = {};
  try {
    payload = (event.data?.json() as PushPayload) ?? {};
  } catch {
    payload = { body: event.data?.text() };
  }

  const title = payload.title ?? AGENT_NAME;
  event.waitUntil(
    self.registration.showNotification(title, {
      body: payload.body ?? '',
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      data: { screen: payload.screen ?? 'dashboard' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const screen = (event.notification.data?.screen as string | undefined) ?? 'dashboard';
  const targetPath = screen === 'dashboard' ? '/' : `/${screen}`;

  event.waitUntil(
    (async () => {
      const allClients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      // Focus an existing tab and route it, otherwise open a new one.
      for (const client of allClients) {
        if ('focus' in client) {
          await client.focus();
          client.postMessage({ type: 'navigate', screen });
          return;
        }
      }
      await self.clients.openWindow(targetPath);
    })(),
  );
});
