/**
 * Job queue port, implemented by the pg-boss adapter in libs/queue.
 * Services never call each other — Postgres (via pg-boss) is the only path
 * from the scheduler (and the HTTP side of the agent) to the job consumers.
 */
export interface EnqueueOptions {
  /**
   * Idempotency key. With `singletonSeconds`, a second job with the same key in
   * the same time slot is not created and enqueue() resolves to null.
   */
  singletonKey?: string;
  /** Slot length for `singletonKey` (pg-boss slots are aligned to the Unix epoch). */
  singletonSeconds?: number;
}

export interface JobQueue {
  /** Enqueue a one-off job. Resolves to the job id, or null if a singleton key deduplicated it. */
  enqueue<TPayload>(
    name: string,
    payload: TPayload,
    options?: EnqueueOptions,
  ): Promise<string | null>;
  /** Register a recurring job on a cron schedule, evaluated in `tz` (IANA; UTC if omitted). */
  schedule<TPayload>(
    name: string,
    cron: string,
    payload: TPayload,
    options?: { tz?: string },
  ): Promise<void>;
}

/** What a consumer learns about the job besides its payload. */
export interface JobMeta {
  id: string;
  /** Dead-letter jobs: what the failed job's handler threw (pg-boss `output`). */
  output?: unknown;
  /** Earlier attempts of this job (0 on the first attempt). */
  retryCount?: number;
  /** Retries the queue policy allows after the first attempt. */
  retryLimit?: number;
}

/**
 * Whether this attempt is the job's last one: if it fails, pg-boss will not
 * retry it. Without metadata (direct calls, catch-up) every attempt is final.
 */
export function isFinalAttempt(meta?: Pick<JobMeta, 'retryCount' | 'retryLimit'>): boolean {
  if (meta?.retryCount === undefined || meta.retryLimit === undefined) return true;
  return meta.retryCount >= meta.retryLimit;
}

/** A typed consumer for a single job name. */
export interface JobHandler<TPayload> {
  readonly name: string;
  handle(payload: TPayload, meta?: JobMeta): Promise<void>;
}
