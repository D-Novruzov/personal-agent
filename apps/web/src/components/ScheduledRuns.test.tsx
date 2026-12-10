import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiClientProvider } from '../api';
import { MockApiClient } from '../api/mock-client';
import type { JobRunDto } from '../api/types';
import { formatDuration, ScheduledRuns } from './ScheduledRuns';

/** The mock client with fixed runs. */
class RunsApi extends MockApiClient {
  alertRuns = 0;
  constructor(private runs: JobRunDto[]) {
    super();
  }
  override async getRecentJobs() {
    return this.runs;
  }
  override async runAlerts() {
    this.alertRuns += 1;
    return { status: 'queued' as const, jobId: 'j1' };
  }
}

const runs: JobRunDto[] = [
  {
    name: 'run-alerts',
    status: 'SUCCEEDED',
    startedAt: '2026-12-08T17:00:00.000Z',
    finishedAt: '2026-12-08T17:00:42.000Z',
    durationMs: 42_000,
    error: null,
    outcome: '2 alert(s): sent to 1 device(s)',
  },
  {
    name: 'run-brief',
    status: 'FAILED',
    startedAt: '2026-12-08T03:30:00.000Z',
    finishedAt: '2026-12-08T03:33:00.000Z',
    durationMs: 180_000,
    error: 'agent process was killed (SIGKILL; likely out of memory)',
    outcome: 'sent to 1 device(s)',
  },
];

function renderRuns(api: RunsApi) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ApiClientProvider value={api}>
        <ScheduledRuns />
      </ApiClientProvider>
    </QueryClientProvider>,
  );
}

describe('Settings: Scheduled runs', () => {
  it('lists each run with status, duration, outcome and error', async () => {
    renderRuns(new RunsApi(runs));
    const list = await screen.findByRole('list', { name: 'Scheduled runs' });
    const items = await within(list).findAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(within(items[0]!).getByText('Daily alerts')).toBeInTheDocument();
    expect(within(items[0]!).getByText('2 alert(s): sent to 1 device(s)')).toBeInTheDocument();
    expect(within(items[0]!).getByText(/42\.0 s/)).toBeInTheDocument();
    expect(within(items[1]!).getByText('failed')).toBeInTheDocument();
    expect(
      within(items[1]!).getByText('agent process was killed (SIGKILL; likely out of memory)'),
    ).toBeInTheDocument();
  });

  it('"Run alerts now" queues a run and says so', async () => {
    const user = userEvent.setup();
    const api = new RunsApi([]);
    renderRuns(api);
    await user.click(screen.getByRole('button', { name: 'Run alerts now' }));
    expect(await screen.findByText(/Queued: alerts not already sent today/)).toBeInTheDocument();
    expect(api.alertRuns).toBe(1);
    expect(await screen.findByText('No runs yet.')).toBeInTheDocument();
  });

  it('formats durations', () => {
    expect(formatDuration(null)).toBe('running…');
    expect(formatDuration(850)).toBe('850 ms');
    expect(formatDuration(180_000)).toBe('3 min');
  });
});
