import { Inject, Injectable } from '@nestjs/common';
import { invokeTool, TOOL, TOOL_REGISTRY, type ToolRegistry } from '@agent/agent';
import { JOB_RUN_REPOSITORY } from '@agent/core';
import type { JobMeta, JobRunRepository } from '@agent/core';
import {
  executeApprovedActionPayloadSchema,
  runAlertsPayloadSchema,
  runBriefPayloadSchema,
} from '@agent/contracts';
import { z } from 'zod';
import { JOB_NAMES } from '@agent/queue';
import { RecordedJob } from './recorded-job';

/**
 * Which job failed. pg-boss copies only the failed job's data (and its error
 * as `output`) into the dead letter, so the queue is recognised by its payload.
 */
export function describeFailedJob(data: unknown): { queue: string; label: string } {
  if (runBriefPayloadSchema.safeParse(data).success) {
    const manual = (data as { trigger?: string }).trigger === 'manual';
    return { queue: JOB_NAMES.RUN_BRIEF, label: manual ? 'Brief (manual run)' : 'Morning brief' };
  }
  if (runAlertsPayloadSchema.safeParse(data).success) {
    return { queue: JOB_NAMES.RUN_ALERTS, label: 'Daily alerts' };
  }
  if (executeApprovedActionPayloadSchema.safeParse(data).success) {
    return { queue: JOB_NAMES.EXECUTE_APPROVED_ACTION, label: 'Sending an approved email' };
  }
  return { queue: 'unknown', label: 'A background job' };
}

/** The failure reason from pg-boss's serialized error (`output`), one short line. */
export function failureReason(output: unknown): string {
  const o = output as { message?: unknown; value?: { message?: unknown } } | null | undefined;
  const message = o?.message ?? o?.value?.message;
  const text =
    typeof message === 'string' ? message : output ? JSON.stringify(output) : 'unknown error';
  const line = text.split('\n')[0] ?? text;
  return line.length > 200 ? `${line.slice(0, 199)}…` : line;
}

/**
 * job-failed: the dead letter of run-brief, run-alerts and
 * execute-approved-action (after their last attempt). Calls notify_user once:
 * "Morning brief failed: <reason>" (AlertSent: once per queue per day).
 */
@Injectable()
export class JobFailedConsumer extends RecordedJob<unknown> {
  readonly name = JOB_NAMES.JOB_FAILED;
  protected readonly schema = z.unknown();

  constructor(
    @Inject(TOOL_REGISTRY) private readonly registry: ToolRegistry,
    @Inject(JOB_RUN_REPOSITORY) jobRuns: JobRunRepository,
  ) {
    super(jobRuns);
  }

  protected async process(data: unknown, meta?: JobMeta): Promise<void> {
    const { queue, label } = describeFailedJob(data);
    const reason = failureReason(meta?.output);
    this.logger.warn(`${queue} failed for good: ${reason}`);
    const result = await invokeTool(
      this.registry.get(TOOL.NOTIFY_USER)!,
      {
        title: `${label} failed`,
        body: `${label} failed: ${reason}`,
        about: [{ kind: 'job-failed', subject: queue }],
      },
      { mode: 'scheduled' },
    );
    if (result.isError) throw new Error(`notify_user failed: ${result.content[0]?.text ?? ''}`);
  }
}
