import tseslint from '@typescript-eslint/eslint-plugin';
import tsparser from '@typescript-eslint/parser';
import prettier from 'eslint-config-prettier';
import globals from 'globals';

/**
 * Architecture boundaries (enforced here, see docs/architecture.md and CLAUDE.md):
 *   - apps never import each other (services talk only through Postgres).
 *   - apps/scheduler must NOT import libs/agent, the Gmail adapters or the
 *     market adapter: it holds no Claude/Gmail/market credentials and only
 *     enqueues jobs.
 *   - libs/core imports nothing (no sibling libs, no app).
 *   - libs/agent depends on ports (libs/core) only — never on concrete adapters.
 *   - apps/web imports only @agent/contracts.
 *
 * To see a violation fail, add `import '@agent/agent';` to
 * apps/scheduler/src/app.module.ts and run `pnpm lint` (see README).
 */

const APPS = ['@agent/agent-app', '@agent/scheduler-app', '@agent/web'];
const otherApps = (self) => ({
  group: APPS.filter((n) => n !== self).flatMap((n) => [n, `${n}/*`]),
  message:
    'Services never import each other — communicate only through Postgres (pg-boss jobs, actions table).',
});
const SCHEDULER_FORBIDDEN = {
  group: [
    '@agent/agent',
    '@agent/agent/*',
    '@agent/gmail',
    '@agent/gmail/*',
    '@agent/market',
    '@agent/market/*',
  ],
  message:
    'apps/scheduler only enqueues jobs: no agent core, no Gmail adapters, no market adapter (it holds no such credentials).',
};
const ADAPTERS = {
  group: [
    '@agent/gmail',
    '@agent/gmail/*',
    '@agent/market',
    '@agent/market/*',
    '@agent/db',
    '@agent/db/*',
  ],
  message: 'libs/agent depends on ports (@agent/core) only; apps bind adapters via DI tokens.',
};

// apps/web is a browser bundle: it may import ONLY @agent/contracts (shared
// zod schemas/types). It must never reach into server-only libs or adapters.
const WEB_FORBIDDEN = {
  group: [
    '@agent/core',
    '@agent/core/*',
    '@agent/db',
    '@agent/db/*',
    '@agent/queue',
    '@agent/queue/*',
    '@agent/gmail',
    '@agent/gmail/*',
    '@agent/market',
    '@agent/market/*',
    '@agent/agent',
    '@agent/agent/*',
  ],
  message: 'apps/web may import only @agent/contracts — never server libs or adapters.',
};

export default [
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/dev-dist/**',
      'libs/db/src/generated/**',
      'libs/db/prisma/migrations/**',
      '**/*.d.ts',
    ],
  },
  {
    files: ['**/*.ts'],
    languageOptions: {
      parser: tsparser,
      parserOptions: { ecmaVersion: 2022, sourceType: 'module' },
      globals: { ...globals.node },
    },
    plugins: { '@typescript-eslint': tseslint },
    rules: {
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/no-explicit-any': 'off',
      'no-console': 'off',
    },
  },

  // libs/core imports nothing from the rest of the monorepo.
  {
    files: ['libs/core/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [{ group: ['@agent/*'] }] }],
    },
  },

  // libs/agent: ports only, no concrete adapters.
  {
    files: ['libs/agent/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [ADAPTERS] }] },
  },

  // agent: HTTP API + all agent runs. May use every adapter, but no other app.
  // The SDK comes only through @agent/agent (loadSdk + AgentOptions), so every
  // query() gets its options — permissions, hooks, env — from one place.
  {
    files: ['apps/agent/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            otherApps('@agent/agent-app'),
            {
              group: ['@anthropic-ai/claude-agent-sdk'],
              message:
                'Use loadSdk() and AgentOptions.build(mode) from @agent/agent: options (permissions, sendGuard, env) are built only there.',
            },
          ],
        },
      ],
    },
  },

  // scheduler: cron + enqueue only.
  {
    files: ['apps/scheduler/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [SCHEDULER_FORBIDDEN, otherApps('@agent/scheduler-app')] },
      ],
    },
  },

  // evals: the real agent against fixture-backed fakes — never real data.
  {
    files: ['evals/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@agent/db',
                '@agent/db/*',
                '@agent/gmail',
                '@agent/gmail/*',
                '@agent/market',
                '@agent/market/*',
                '**/adapters/*',
              ],
              message:
                'Evals use the fakes in evals/fakes.ts only: no database, Gmail or Finnhub adapters.',
            },
          ],
        },
      ],
    },
  },

  // web: browser app (tsx + DOM globals). Boundary: @agent/contracts only.
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    ignores: ['apps/web/dist/**', 'apps/web/dev-dist/**'],
    languageOptions: {
      parser: tsparser,
      parserOptions: {
        ecmaVersion: 2022,
        sourceType: 'module',
        ecmaFeatures: { jsx: true },
      },
      globals: { ...globals.browser, ...globals.serviceworker },
    },
    plugins: { '@typescript-eslint': tseslint },
    rules: {
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/no-explicit-any': 'off',
      'no-restricted-imports': ['error', { patterns: [WEB_FORBIDDEN] }],
    },
  },

  prettier,
];
