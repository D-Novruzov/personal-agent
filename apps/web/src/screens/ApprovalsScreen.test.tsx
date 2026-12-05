import { describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiClientProvider } from '../api';
import { MockApiClient } from '../api/mock-client';
import { ApprovalsScreen } from './ApprovalsScreen';

function renderScreen() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ApiClientProvider value={new MockApiClient()}>
        <ApprovalsScreen />
      </ApiClientProvider>
    </QueryClientProvider>,
  );
}

describe('ApprovalsScreen', () => {
  it('shows the sending account in the approve confirmation dialog', async () => {
    const user = userEvent.setup();
    renderScreen();

    // Wait for the (university) action card to load, then approve it.
    const subject = await screen.findByText('Distributed Systems project — draft submission');
    const card = subject.closest('div.rounded-xl') as HTMLElement;
    await user.click(within(card).getByRole('button', { name: 'Approve' }));

    // The confirmation dialog must name the sending account and recipient.
    const dialog = await screen.findByRole('dialog', { name: /confirm send/i });
    // Account name appears both in the sentence (<strong>) and the badge.
    expect(within(dialog).getAllByText('University').length).toBeGreaterThan(0);
    expect(within(dialog).getByText(/Sending from your/i)).toBeInTheDocument();
    expect(within(dialog).getByText('a.lindqvist@uni.example.edu')).toBeInTheDocument();
  });

  it('lists both pending actions with account badges', async () => {
    renderScreen();
    await waitFor(() => {
      expect(screen.getByText('Personal')).toBeInTheDocument();
      expect(screen.getByText('University')).toBeInTheDocument();
    });
  });
});
