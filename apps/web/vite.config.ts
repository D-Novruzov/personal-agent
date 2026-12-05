/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tsconfigPaths from 'vite-tsconfig-paths';
import { VitePWA } from 'vite-plugin-pwa';

// The dev server proxies /api to the api service so `http` API mode works
// locally without CORS. In `mock` mode (default) no network calls are made.
export default defineConfig({
  plugins: [
    react(),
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
        name: 'Personal Agent',
        short_name: 'Agent',
        description: 'Your personal agent: brief, chat, approvals, deadlines.',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        background_color: '#0b0f17',
        theme_color: '#0b0f17',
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
