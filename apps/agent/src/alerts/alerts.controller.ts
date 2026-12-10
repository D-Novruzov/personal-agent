import { Controller, Inject, Post } from '@nestjs/common';
import { JOB_QUEUE } from '@agent/core';
import type { JobQueue } from '@agent/core';
import { runAlertsPayloadSchema, type RunAlertsResponse } from '@agent/contracts';
import { DailyAlertsJob, JOB_NAMES, MANUAL_ALERTS_SINGLETON } from '@agent/queue';

@Controller('alerts')
export class AlertsController {
  constructor(
    private readonly dailyAlerts: DailyAlertsJob,
    @Inject(JOB_QUEUE) private readonly queue: JobQueue,
  ) {}

  /**
   * POST /api/alerts/run — "Run alerts now": the scheduler's run-alerts payload
   * as of now (same DailyAlertsJob code), queued with trigger "manual".
   * Idempotency key "alerts:manual" with a 120 s slot, like the manual brief.
   * Items already notified today are not sent again.
   */
  @Post('run')
  async run(): Promise<RunAlertsResponse> {
    const payload = runAlertsPayloadSchema.parse({
      ...(await this.dailyAlerts.alertsPayload(new Date())),
      trigger: 'manual',
    });
    const jobId = await this.queue.enqueue(JOB_NAMES.RUN_ALERTS, payload, MANUAL_ALERTS_SINGLETON);
    return jobId ? { status: 'queued', jobId } : { status: 'already_running', jobId: null };
  }
}
