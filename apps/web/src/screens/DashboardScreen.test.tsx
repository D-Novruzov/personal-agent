import { beforeAll, describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { ApiClientProvider } from '../api';
import { MockApiClient } from '../api/mock-client';
import { ThemeProvider } from '../components/ThemeProvider';
import { DashboardScreen } from './DashboardScreen';
import { ChatProvider } from '../hooks/ChatProvider';

beforeAll(() => {
  // jsdom has no matchMedia; ThemeProvider reads it for the initial theme.
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
});

function renderDashboard() {
  const api = new MockApiClient();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ApiClientProvider value={api}>
        <ThemeProvider>
          <ChatProvider>
            <MemoryRouter>
              <DashboardScreen />
            </MemoryRouter>
          </ChatProvider>
        </ThemeProvider>
      </ApiClientProvider>
    </QueryClientProvider>,
  );
  return api;
}

describe('DashboardScreen pending drafts', () => {
  it('has Approve on each draft, which asks for confirmation naming the account and recipient', async () => {
    const user = userEvent.setup();
    renderDashboard();

    const subject = await screen.findByText('Distributed Systems project — draft submission');
    const card = subject.closest('article') as HTMLElement;
    await user.click(within(card).getByRole('button', { name: 'Approve' }));

    const dialog = await screen.findByRole('dialog', { name: /confirm send/i });
    expect(within(dialog).getByText(/Sending from your/i)).toBeInTheDocument();
    expect(within(dialog).getAllByText('University').length).toBeGreaterThan(0);
    expect(within(dialog).getByText('a.lindqvist@uni.example.edu')).toBeInTheDocument();

    // Nothing is approved until "Confirm & send".
    await user.click(within(dialog).getByRole('button', { name: 'Confirm & send' }));
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: /confirm send/i })).not.toBeInTheDocument(),
    );
    await waitFor(() =>
      expect(
        screen.queryByText('Distributed Systems project — draft submission'),
      ).not.toBeInTheDocument(),
    );
    expect(await screen.findByText('Approved. The send job is queued.')).toBeInTheDocument();
  });

  it('Cancel closes the confirmation without approving', async () => {
    const user = userEvent.setup();
    renderDashboard();
    const subject = await screen.findByText('Distributed Systems project — draft submission');
    await user.click(
      within(subject.closest('article') as HTMLElement).getByRole('button', { name: 'Approve' }),
    );
    const dialog = await screen.findByRole('dialog', { name: /confirm send/i });
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.getByText('Distributed Systems project — draft submission')).toBeInTheDocument();
  });

  it('shows the app navigation (tab bar) so Chat and Approvals are reachable', async () => {
    renderDashboard();
    const tabs = await screen.findByRole('navigation', { name: 'Primary' });
    for (const name of ['Home', 'Chat', 'Brief', 'Approve', 'Due', 'Settings']) {
      expect(within(tabs).getByText(name)).toBeInTheDocument();
    }
  });
});
