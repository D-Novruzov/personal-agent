/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tsconfigPaths from 'vite-tsconfig-paths';
import { VitePWA } from 'vite-plugin-pwa';
// Relative import: the config runs in Node, outside the app's path aliases.
import { AGENT_NAME } from '../../libs/contracts/src/identity';

// The dev server proxies /api to the api service so `http` API mode works
// locally without CORS. In `mock` mode (default) no network calls are made.
export default defineConfig({
  plugins: [
    react(),
    // index.html uses %AGENT_NAME% for the title.
    {
      name: 'agent-name',
      transformIndexHtml: (html) => html.replaceAll('%AGENT_NAME%', AGENT_NAME),
    },
    // Resolves the @agent/contracts path alias from tsconfig.json to source.
    tsconfigPaths(),
    VitePWA({
      // injectManifest lets us ship a hand-written service worker (push +
      // notification click handling) while workbox still precaches the shell.
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      // Serve the SW in dev too, so push/notifications can be exercised.
      devOptions: { enabled: true, type: 'module' },
      includeAssets: ['favicon.svg', 'pwa-192x192.png', 'pwa-512x512.png'],
      manifest: {
        name: `${AGENT_NAME} // Daily Brief`,
        short_name: AGENT_NAME,
        description: `${AGENT_NAME} — your personal agent: daily brief, inbox triage and markets.`,
        display: 'standalone',
        start_url: '/',
        scope: '/',
        background_color: '#090B0E',
        theme_color: '#090B0E',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
    }),
  ],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
  },
});
