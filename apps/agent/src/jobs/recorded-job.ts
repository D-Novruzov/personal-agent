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
    try {
      await this.process(parsed.data, meta);
      await this.jobRuns.finish(run.id, 'SUCCEEDED');
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      await this.jobRuns.finish(run.id, 'FAILED', error.slice(0, 500));
      throw err;
    }
  }

  protected abstract process(payload: TPayload, meta?: JobMeta): Promise<void>;
}
