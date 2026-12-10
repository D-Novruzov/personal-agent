import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import type { GlobalSetupContext } from 'vitest/node';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';

declare module 'vitest' {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

let container: StartedPostgreSqlContainer | undefined;

/**
 * A disposable database with the app's migrations applied. Uses
 * TEST_DATABASE_URL when set (it must be a throwaway database: tests create
 * pg-boss jobs and job runs); otherwise starts postgres:17 in Docker.
 */
export default async function setup({ provide }: GlobalSetupContext): Promise<() => Promise<void>> {
  let url = process.env.TEST_DATABASE_URL;
  if (!url) {
    container = await new PostgreSqlContainer('postgres:17').start();
    url = container.getConnectionUri();
  }
  const root = resolve(__dirname, '../..');
  execFileSync(
    process.execPath,
    [
      resolve(root, 'libs/db/node_modules/prisma/build/index.js'),
      'migrate',
      'deploy',
      '--schema',
      resolve(root, 'libs/db/prisma/schema.prisma'),
    ],
    { env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' },
  );
  provide('databaseUrl', url);
  return async () => {
    await container?.stop();
  };
}
