import { useDeadlines, useUpdateDeadline } from '../hooks/queries';
import { AccountBadge } from '../components/AccountBadge';
import type { Deadline } from '../api/types';

function relative(dueAt: string): string {
  const diffMs = new Date(dueAt).getTime() - Date.now();
  const days = Math.round(diffMs / 86_400_000);
  if (days < 0) return `${Math.abs(days)}d overdue`;
  if (days === 0) return 'due today';
  if (days === 1) return 'due tomorrow';
  return `in ${days}d`;
}

export function DeadlinesScreen() {
  const { data: deadlines, isLoading } = useDeadlines();
  const update = useUpdateDeadline();
  const upcoming = deadlines?.filter((d) => d.status === 'UPCOMING') ?? [];

  return (
    <div className="p-4">
      <h1 className="mb-4 text-xl font-semibold">Deadlines</h1>
      {isLoading && <p className="text-sm text-slate-400">Loading…</p>}
      {!isLoading && upcoming.length === 0 && (
        <p className="text-sm text-slate-400">Nothing upcoming.</p>
      )}

      <ul className="space-y-3">
        {upcoming.map((d: Deadline) => (
          <li
            key={d.id}
            className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800"
          >
            <div className="min-w-0">
              <div className="mb-1 flex items-center gap-2">
                <AccountBadge account={d.account} />
                <span className="text-xs text-slate-400">{relative(d.dueAt)}</span>
              </div>
              <p className="truncate font-medium">{d.title}</p>
              <p className="text-xs text-slate-400">{new Date(d.dueAt).toLocaleString()}</p>
              {d.note && <p className="text-xs text-amber-600 dark:text-amber-400">⚠ {d.note}</p>}
            </div>
            <div className="flex shrink-0 gap-2">
              <button
                onClick={() => update.mutate({ id: d.id, status: 'DONE' })}
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs text-white dark:bg-white dark:text-slate-900"
              >
                Done
              </button>
              <button
                onClick={() => update.mutate({ id: d.id, status: 'DISMISSED' })}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700"
              >
                Dismiss
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
