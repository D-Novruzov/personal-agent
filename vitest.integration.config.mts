import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';

// pnpm test:integration — real Postgres + real pg-boss (no fakes). The global
// setup starts a throwaway postgres:17 container (testcontainers; needs
// Docker) unless TEST_DATABASE_URL points at an existing, disposable database.
export default defineConfig({
  plugins: [tsconfigPaths({ projects: ['./tsconfig.base.json'] })],
  test: {
    globals: true,
    environment: 'node',
    include: ['**/*.int.spec.ts'],
    exclude: ['**/node_modules/**', '**/dist/**'],
    globalSetup: ['./test/integration/global-setup.ts'],
    // One database: files run one after another.
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 180_000,
  },
});
