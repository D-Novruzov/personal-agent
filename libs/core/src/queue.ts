/**
 * Job queue port. api enqueues; worker consumes. Implemented by the pg-boss
 * adapter in libs/queue. Services never call each other — the queue (backed by
 * Postgres) is the only path from api to worker.
 */
export interface JobQueue {
  /** Enqueue a one-off job. Resolves to the job id (or null if deduplicated). */
  enqueue<TPayload>(name: string, payload: TPayload): Promise<string | null>;
  /** Register a recurring job on a cron schedule. */
  schedule<TPayload>(name: string, cron: string, payload: TPayload): Promise<void>;
}

/** A typed consumer for a single job name. Registered by the worker. */
export interface JobHandler<TPayload> {
  readonly name: string;
  handle(payload: TPayload): Promise<void>;
}
