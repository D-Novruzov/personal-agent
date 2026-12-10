import { useRecentJobs, useRunAlerts } from '../hooks/queries';
import type { JobRunDto } from '../api/types';

/** Human names for the queues and ticks in /api/jobs/recent. */
const JOB_NAMES: Record<string, string> = {
  'morning-brief': 'Morning brief (scheduler tick)',
  'daily-alerts': 'Daily alerts (scheduler tick)',
  'run-brief': 'Morning brief',
  'run-alerts': 'Daily alerts',
  'execute-approved-action': 'Approved email',
  'job-failed': 'Failure notice',
  'notify-failure': 'Failure notice (tick)',
  'scheduler-self-check': 'Scheduler self-check',
};

export const jobName = (name: string) => JOB_NAMES[name] ?? name;

export function formatDuration(ms: number | null): string {
  if (ms === null) return 'running…';
  if (ms < 1_000) return `${ms} ms`;
  if (ms < 60_000) return `${(ms / 1_000).toFixed(1)} s`;
  return `${Math.round(ms / 60_000)} min`;
}

const STATUS_STYLE: Record<JobRunDto['status'], string> = {
  SUCCEEDED: 'text-green-600',
  FAILED: 'text-red-600',
  RUNNING: 'text-amber-600',
};

/** "Run alerts now" and the last runs: status, time, duration, outcome and error. */
export function ScheduledRuns() {
  const jobs = useRecentJobs();
  const runAlerts = useRunAlerts();

  return (
    <section>
      <h2 className="mb-2 font-medium">Scheduled runs</h2>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => runAlerts.mutate()}
          disabled={runAlerts.isPending}
          className="min-h-11 rounded-lg border border-slate-300 px-4 py-2 text-sm disabled:opacity-50 dark:border-slate-700"
        >
          {runAlerts.isPending ? 'Queuing…' : 'Run alerts now'}
        </button>
        {runAlerts.data && (
          <span className="text-sm text-slate-500">
            {runAlerts.data.status === 'queued'
              ? 'Queued: alerts not already sent today will be pushed.'
              : 'An alert run is already queued.'}
          </span>
        )}
        {runAlerts.error && (
          <span role="alert" className="text-sm text-red-600">
            {runAlerts.error instanceof Error ? runAlerts.error.message : 'Could not queue alerts.'}
          </span>
        )}
      </div>
      {jobs.isLoading && <p className="text-sm text-slate-400">Loading runs…</p>}
      {jobs.error && (
        <p role="alert" className="text-sm text-red-600">
          {jobs.error instanceof Error ? jobs.error.message : 'Could not load runs.'}
        </p>
      )}
      {jobs.data?.length === 0 && <p className="text-sm text-slate-400">No runs yet.</p>}
      <ul className="space-y-2" aria-label="Scheduled runs">
        {jobs.data?.map((run, i) => (
          <li
            key={`${run.name}-${run.startedAt}-${i}`}
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-800"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <strong>{jobName(run.name)}</strong>
              <span className={STATUS_STYLE[run.status]}>{run.status.toLowerCase()}</span>
            </div>
            <div className="text-xs text-slate-400">
              {new Date(run.startedAt).toLocaleString()} · {formatDuration(run.durationMs)}
            </div>
            {run.outcome && (
              <p className="mt-1 text-slate-600 dark:text-slate-300">{run.outcome}</p>
            )}
            {run.error && <p className="mt-1 break-words text-red-600">{run.error}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
