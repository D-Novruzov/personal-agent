import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';

// vite-tsconfig-paths makes the @agent/* aliases from tsconfig.base.json
// resolve to the libraries' source during tests — no build step required.
// Use the base config for every file: the per-package tsconfigs exclude
// *.spec.ts, which would make specs fall back to the built dist/.
export default defineConfig({
  plugins: [tsconfigPaths({ projects: ['./tsconfig.base.json'] })],
  test: {
    globals: true,
    environment: 'node',
    include: ['**/*.{test,spec}.ts'],
    // apps/web has its own jsdom-based Vitest config (pnpm --filter @agent/web test).
    // *.int.spec.ts need Postgres: pnpm test:integration (vitest.integration.config.mts).
    exclude: ['**/node_modules/**', '**/dist/**', 'apps/web/**', '**/*.int.spec.ts'],
  },
});
