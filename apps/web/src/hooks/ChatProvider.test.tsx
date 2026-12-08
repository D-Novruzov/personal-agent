import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';
import { ApiClientProvider } from '../api';
import { MockApiClient } from '../api/mock-client';
import type { ChatHandlers, ChatRequest } from '../api/types';
import { ThemeProvider } from '../components/ThemeProvider';
import { ChatScreen } from '../screens/ChatScreen';
import { DashboardScreen } from '../screens/DashboardScreen';
import { CHAT_STORAGE_KEY, ChatProvider, INTERRUPTED, loadStoredChat } from './ChatProvider';

beforeAll(() => {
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

beforeEach(() => sessionStorage.clear());

/** Answers instantly; with `hold`, the reply waits until release() is called. */
class FakeChatApi extends MockApiClient {
  requests: ChatRequest[] = [];
  reset = false;
  private releaseFn: (() => void) | null = null;
  hold = false;

  release() {
    this.releaseFn?.();
  }

  override async chat(req: ChatRequest, handlers: ChatHandlers): Promise<void> {
    this.requests.push(req);
    if (this.reset) handlers.onReset?.('Earlier context was reset; continuing in a new session');
    if (this.hold) await new Promise<void>((r) => (this.releaseFn = r));
    handlers.onToken(`Reply to ${req.message}`);
    handlers.onDone('sess-1');
  }
}

function setup(api = new FakeChatApi()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrap = (child: ReactNode) => (
    <QueryClientProvider client={client}>
      <ApiClientProvider value={api}>
        <ThemeProvider>
          <ChatProvider>
            <MemoryRouter>{child}</MemoryRouter>
          </ChatProvider>
        </ThemeProvider>
      </ApiClientProvider>
    </QueryClientProvider>
  );
  return { api, wrap };
}

async function sendInChat(text: string) {
  const user = userEvent.setup();
  await user.type(screen.getByRole('textbox', { name: 'Message' }), text);
  await user.click(screen.getByRole('button', { name: 'Send' }));
}

async function openDashboardChat() {
  const user = userEvent.setup();
  const nav = screen.getAllByRole('navigation', { name: 'Dashboard views' })[0]!;
  await user.click(within(nav).getByRole('button', { name: /Chat/ }));
}

describe('ChatProvider', () => {
  it('keeps the conversation when ChatScreen unmounts and remounts', async () => {
    const { wrap } = setup();
    const view = render(wrap(<ChatScreen />));
    await sendInChat('hello');
    expect(await screen.findByText('Reply to hello')).toBeInTheDocument();

    view.rerender(wrap(<p>Another screen</p>));
    expect(screen.queryByText('Reply to hello')).not.toBeInTheDocument();
    view.rerender(wrap(<ChatScreen />));
    expect(screen.getByText('hello')).toBeInTheDocument();
    expect(screen.getByText('Reply to hello')).toBeInTheDocument();
  });

  it('a stream keeps running while ChatScreen is not mounted', async () => {
    const api = new FakeChatApi();
    api.hold = true;
    const { wrap } = setup(api);
    const view = render(wrap(<ChatScreen />));
    await sendInChat('slow');
    view.rerender(wrap(<p>Another screen</p>));
    api.release();
    view.rerender(wrap(<ChatScreen />));
    expect(await screen.findByText('Reply to slow')).toBeInTheDocument();
  });

  it('Dashboard and Chat share one conversation and one session', async () => {
    const { api, wrap } = setup();
    const view = render(wrap(<ChatScreen />));
    await sendInChat('from chat');
    await screen.findByText('Reply to from chat');

    view.rerender(wrap(<DashboardScreen />));
    await openDashboardChat();
    expect(screen.getByText('from chat')).toBeInTheDocument();
    expect(screen.getByText('Reply to from chat')).toBeInTheDocument();

    const user = userEvent.setup();
    await user.type(screen.getByRole('textbox', { name: /Message/ }), 'from dashboard');
    await user.click(screen.getByRole('button', { name: 'Send message' }));
    await screen.findByText('Reply to from dashboard');
    expect(api.requests.map((r) => r.sessionId)).toEqual([undefined, 'sess-1']);
  });

  it('persists messages and sessionId in sessionStorage and restores them', async () => {
    const first = setup();
    const view = render(first.wrap(<ChatScreen />));
    await sendInChat('remember me');
    await screen.findByText('Reply to remember me');
    await waitFor(() =>
      expect(JSON.parse(sessionStorage.getItem(CHAT_STORAGE_KEY)!).sessionId).toBe('sess-1'),
    );
    view.unmount();

    // A reload: a brand-new provider tree.
    const second = setup();
    render(second.wrap(<ChatScreen />));
    expect(screen.getByText('remember me')).toBeInTheDocument();
    expect(screen.getByText('Reply to remember me')).toBeInTheDocument();
    await sendInChat('again');
    await screen.findByText('Reply to again');
    expect(second.api.requests[0]?.sessionId).toBe('sess-1');
  });

  it('marks a reply that was streaming during a reload as interrupted', () => {
    sessionStorage.setItem(
      CHAT_STORAGE_KEY,
      JSON.stringify({
        sessionId: 's',
        messages: [
          { id: 'u', role: 'user', text: 'q' },
          { id: 'a', role: 'assistant', text: 'half an ans', complete: false },
        ],
      }),
    );
    expect(loadStoredChat().messages.at(-1)?.text).toBe(`half an ans ${INTERRUPTED}`);
  });

  it('survives unreadable storage', () => {
    sessionStorage.setItem(CHAT_STORAGE_KEY, '{not json');
    expect(loadStoredChat()).toEqual({ messages: [] });
  });

  it('caps stored messages at 100', async () => {
    const many = Array.from({ length: 150 }, (_, i) => ({
      id: `m${i}`,
      role: 'user',
      text: `m${i}`,
    }));
    sessionStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify({ messages: many }));
    const { wrap } = setup();
    render(wrap(<ChatScreen />));
    await waitFor(() =>
      expect(JSON.parse(sessionStorage.getItem(CHAT_STORAGE_KEY)!).messages).toHaveLength(100),
    );
  });

  it('New chat clears the messages, the storage and the session', async () => {
    const { api, wrap } = setup();
    render(wrap(<ChatScreen />));
    await sendInChat('one');
    await screen.findByText('Reply to one');

    await userEvent.setup().click(screen.getByRole('button', { name: 'New chat' }));
    expect(screen.queryByText('Reply to one')).not.toBeInTheDocument();
    expect(sessionStorage.getItem(CHAT_STORAGE_KEY)).toBeNull();

    await sendInChat('two');
    await screen.findByText('Reply to two');
    expect(api.requests.map((r) => r.sessionId)).toEqual([undefined, undefined]);
  });

  it('shows the reset note when the server could not resume the session', async () => {
    const api = new FakeChatApi();
    api.reset = true;
    const { wrap } = setup(api);
    render(wrap(<ChatScreen />));
    await sendInChat('hi');
    expect(
      await screen.findByText('Earlier context was reset; continuing in a new session'),
    ).toBeInTheDocument();
    expect(await screen.findByText('Reply to hi')).toBeInTheDocument();
  });
});
