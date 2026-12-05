import tseslint from '@typescript-eslint/eslint-plugin';
import tsparser from '@typescript-eslint/parser';
import prettier from 'eslint-config-prettier';
import globals from 'globals';

/**
 * Architecture boundaries (enforced here, see docs/architecture.md):
 *   - apps/api and apps/worker must NOT import the Gmail SEND adapter
 *     (@agent/gmail/sender) nor any other app.
 *   - no app may import another app (services never call each other).
 *   - apps/sender may use @agent/gmail/sender but no other app.
 *   - libs/core imports nothing (no sibling libs, no app).
 *
 * To see a violation fail, add `import '@agent/gmail/sender';` to
 * apps/api/src/app.module.ts and run `pnpm lint` (see README).
 */

const SEND_ADAPTER = {
  group: ['@agent/gmail/sender', '@agent/gmail/sender/*'],
  message:
    'The Gmail SEND adapter is only allowed in apps/sender. api/worker hold READ tokens only.',
};
const otherApp = (...names) => ({
  group: names.flatMap((n) => [n, `${n}/*`]),
  message: 'Services never import each other — communicate only through Postgres (jobs/actions).',
});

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

  // api / worker: READ side — no SEND adapter, no other app.
  {
    files: ['apps/api/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [SEND_ADAPTER, otherApp('@agent/worker', '@agent/sender')] },
      ],
    },
  },
  {
    files: ['apps/worker/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [SEND_ADAPTER, otherApp('@agent/api', '@agent/sender')] },
      ],
    },
  },

  // sender: SEND side — may use the send adapter, but not other apps.
  {
    files: ['apps/sender/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [otherApp('@agent/api', '@agent/worker')] }],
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
