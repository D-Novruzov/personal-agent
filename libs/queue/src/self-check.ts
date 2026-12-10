import type PgBoss from 'pg-boss';
import { QUEUE_POLICIES, pgBossQueueOptions } from './queue-policies';
import { SEND_OPTION_SAMPLES } from './send-options';

/**
 * pg-boss's own argument validation: the asserts send(), createQueue() and the
 * constructor run before touching the database. pg-boss 10 does not export
 * it, so it is loaded from its source; the integration tests
 * (pg-boss.int.spec.ts) check this against a real pg-boss and Postgres.
 */
interface Attorney {
  getConfig(options: PgBoss.ConstructorOptions): Record<string, unknown>;
  checkSendArgs(args: unknown[], config: Record<string, unknown>): unknown;
  checkQueueArgs(name: string, options: Record<string, unknown>): unknown;
}

function loadAttorney(): Attorney {
  return require('pg-boss/src/attorney') as Attorney;
}

export interface SelfCheckResult {
  ok: boolean;
  /** One line per rejected combination, e.g. "send run-brief {…}: throttling interval …". */
  problems: string[];
  checkedAt: string;
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/**
 * Validates the constructor options, every queue policy and every send-option
 * shape in use against pg-boss's validation, without touching the database.
 * Returns every combination pg-boss would reject.
 */
export function validatePgBossOptions(
  constructorOptions: PgBoss.ConstructorOptions,
  attorney: Attorney = loadAttorney(),
): string[] {
  const problems: string[] = [];
  let config: Record<string, unknown>;
  try {
    config = attorney.getConfig(constructorOptions);
  } catch (err) {
    return [`pg-boss constructor options: ${message(err)}`];
  }
  for (const name of Object.keys(QUEUE_POLICIES)) {
    const options = pgBossQueueOptions(name);
    try {
      attorney.checkQueueArgs(name, { ...options });
    } catch (err) {
      problems.push(`queue ${name} ${JSON.stringify(options)}: ${message(err)}`);
    }
  }
  for (const { queue, options } of SEND_OPTION_SAMPLES) {
    try {
      attorney.checkSendArgs([queue, {}, { ...options }], config);
    } catch (err) {
      problems.push(`send ${queue} ${JSON.stringify(options)}: ${message(err)}`);
    }
  }
  return problems;
}

/** JobRun name of the scheduler's startup self-check (the agent's /api/health reads its last row). */
export const SCHEDULER_SELF_CHECK = 'scheduler-self-check';
