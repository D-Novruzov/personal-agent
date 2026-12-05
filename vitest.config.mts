import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';

// vite-tsconfig-paths makes the @agent/* aliases from tsconfig.base.json
// resolve to the libraries' source during tests — no build step required.
export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    globals: true,
    environment: 'node',
    include: ['**/*.{test,spec}.ts'],
    // apps/web has its own jsdom-based Vitest config (pnpm --filter @agent/web test).
    exclude: ['**/node_modules/**', '**/dist/**', 'apps/web/**'],
  },
});
