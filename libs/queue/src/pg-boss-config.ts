import type PgBoss from 'pg-boss';

/**
 * How long pg-boss keeps completed (and failed) jobs in its job table before
 * archiving them: 2 days.
 *
 * pg-boss rejects send() with `singletonSeconds` larger than this ("throttling
 * interval … cannot exceed archive interval …"): a singleton slot only
 * deduplicates while the earlier job is still in the job table. The default
 * (12 h) rejected every one-day daily slot, so no scheduled run ever started.
 * Both containers run pg-boss maintenance, so they must use the same value:
 * always build the options here.
 */
export const ARCHIVE_COMPLETED_AFTER_SECONDS = 2 * 86_400;

export interface PgBossQueueOptions {
  connectionString: string;
  /**
   * Run pg-boss's cron monitor (timekeeper). Only the scheduler does; the
   * agent's instance consumes jobs and must not fire schedules.
   */
  schedule: boolean;
}

/** The pg-boss constructor options of every instance (scheduler and agent). */
export function pgBossOptions(options: PgBossQueueOptions): PgBoss.ConstructorOptions {
  return {
    connectionString: options.connectionString,
    schedule: options.schedule,
    archiveCompletedAfterSeconds: ARCHIVE_COMPLETED_AFTER_SECONDS,
  };
}
