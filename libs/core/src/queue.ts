/**
 * Job queue port, implemented by the pg-boss adapter in libs/queue.
 * Services never call each other — Postgres (via pg-boss) is the only path
 * from the scheduler (and the HTTP side of the agent) to the job consumers.
 */
export interface JobQueue {
  /** Enqueue a one-off job. Resolves to the job id (or null if deduplicated). */
  enqueue<TPayload>(name: string, payload: TPayload): Promise<string | null>;
  /** Register a recurring job on a cron schedule, evaluated in `tz` (IANA; UTC if omitted). */
  schedule<TPayload>(
    name: string,
    cron: string,
    payload: TPayload,
    options?: { tz?: string },
  ): Promise<void>;
}

/** A typed consumer for a single job name. */
export interface JobHandler<TPayload> {
  readonly name: string;
  handle(payload: TPayload): Promise<void>;
}
