// Hand-written fakes for the job consumer tests (no mocking library).
import type {
  AlertSentRepository,
  JobRun,
  JobRunRepository,
  JobRunStatus,
  Notification,
  Notifier,
  NotifyResult,
} from '@agent/core';

/** Records every push; `devices` decides how many accept it (0 = none subscribed). */
export class FakeNotifier implements Notifier {
  sent: Notification[] = [];
  devices = 1;
  error: Error | null = null;
  async notify(n: Notification): Promise<NotifyResult> {
    if (this.error) throw this.error;
    this.sent.push(n);
    return { delivered: this.devices, subscriptions: this.devices };
  }
}

export class FakeAlertsSent implements AlertSentRepository {
  rows = new Set<string>();
  async sentOn(keys: readonly string[], date: string) {
    return keys.filter((k) => this.rows.has(`${date}|${k}`));
  }
  async record(keys: readonly string[], date: string) {
    for (const k of keys) this.rows.add(`${date}|${k}`);
  }
}

export class FakeRuns implements JobRunRepository {
  runs: JobRun[] = [];
  async start(jobName: string): Promise<JobRun> {
    const run: JobRun = {
      id: `r${this.runs.length + 1}`,
      jobName,
      startedAt: new Date(),
      finishedAt: null,
      status: 'RUNNING',
      error: null,
      outcome: null,
    };
    this.runs.push(run);
    return run;
  }
  async finish(
    id: string,
    status: Exclude<JobRunStatus, 'RUNNING'>,
    error: string | null = null,
    outcome: string | null = null,
  ): Promise<JobRun> {
    const run = this.runs.find((r) => r.id === id)!;
    Object.assign(run, { status, error, outcome, finishedAt: new Date() });
    return run;
  }
  async recent(limit: number) {
    return [...this.runs].reverse().slice(0, limit);
  }
  async succeededSince() {
    return false;
  }
  async lastRun(jobName: string) {
    return this.runs.filter((r) => r.jobName === jobName).at(-1) ?? null;
  }
  async failStale() {
    return 0;
  }
  /** The single finished run (most tests run one job once). */
  get last(): JobRun {
    return this.runs.at(-1)!;
  }
}
