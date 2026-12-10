import { Logger } from '@nestjs/common';
import type { JobHandler, JobMeta, JobRunRepository } from '@agent/core';
import type { ZodType, ZodTypeDef } from 'zod';

/**
 * Template Method for the agent's job consumers.
 *
 * handle() is the fixed algorithm:
 *   1. record a JobRun named after the queue (RUNNING)
 *   2. validate the payload — a zod error is permanent: logged, recorded as
 *      FAILED, and the handler returns WITHOUT throwing (no retry, no dead letter)
 *   3. process() — the step subclasses implement
 *   4. record SUCCEEDED, or FAILED with the error and rethrow, so pg-boss
 *      applies the queue's retry policy and finally the dead letter (job-failed)
 *
 * process() may instead return `{ failed }`: a final failure the subclass has
 * already handled (e.g. notified the user). It is recorded as FAILED but not
 * thrown, so it is neither retried nor dead-lettered.
 *
 * process() can set `run.outcome` (e.g. the notification outcome, "sent to 1
 * device(s)"); it is stored on the JobRun row whatever the status.
 */
export abstract class RecordedJob<TPayload> implements JobHandler<unknown> {
  abstract readonly name: string;
  protected abstract readonly schema: ZodType<TPayload, ZodTypeDef, unknown>;
  protected readonly logger = new Logger(this.constructor.name);

  protected constructor(protected readonly jobRuns: JobRunRepository) {}

  async handle(raw: unknown, meta?: JobMeta): Promise<void> {
    const run = await this.jobRuns.start(this.name);
    const parsed = this.schema.safeParse(raw);
    if (!parsed.success) {
      const issues = parsed.error.issues
        .map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`)
        .join('; ');
      const error = `invalid payload, not retried: ${issues}`;
      this.logger.error(`${this.name}: ${error}`);
      await this.jobRuns.finish(run.id, 'FAILED', error);
      return;
    }
    const record: RunRecord = { outcome: null };
    try {
      const result = await this.process(parsed.data, meta, record);
      if (result?.failed) {
        await this.jobRuns.finish(run.id, 'FAILED', result.failed.slice(0, 500), record.outcome);
      } else {
        await this.jobRuns.finish(run.id, 'SUCCEEDED', null, record.outcome);
      }
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      await this.jobRuns.finish(run.id, 'FAILED', error.slice(0, 500), record.outcome);
      throw err;
    }
  }

  protected abstract process(
    payload: TPayload,
    meta: JobMeta | undefined,
    run: RunRecord,
  ): Promise<void | HandledFailure>;
}

/** What a run reports besides its status; stored on its JobRun row. */
export interface RunRecord {
  outcome: string | null;
}

/** A final failure the job already dealt with: recorded, not retried. */
export interface HandledFailure {
  failed: string;
}
