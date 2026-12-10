import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { ApiClientProvider } from '../api';
import { MockApiClient } from '../api/mock-client';
import type { ChatHandlers, ChatRequest, SettingsUpdate } from '../api/types';
import { ChatProvider } from '../hooks/ChatProvider';
import { ChatScreen } from './ChatScreen';
import { FakeRecognition, installRecognition, removeRecognition } from '../test/speech-fakes';

beforeAll(() => {
  // The phone's UI language is English; dictation must still follow the setting.
  Object.defineProperty(navigator, 'language', { value: 'en-US', configurable: true });
});
beforeEach(() => {
  sessionStorage.clear();
  installRecognition();
});
afterEach(removeRecognition);

class FakeApi extends MockApiClient {
  requests: ChatRequest[] = [];
  updates: SettingsUpdate[] = [];
  override async chat(req: ChatRequest, handlers: ChatHandlers): Promise<void> {
    this.requests.push(req);
    handlers.onToken('ok');
    handlers.onDone('sess-1');
  }
  override async getSettings() {
    return super.getSettings();
  }
  override async updateSettings(update: SettingsUpdate) {
    this.updates.push(update);
    return super.updateSettings(update);
  }
}

function setup() {
  const api = new FakeApi();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ApiClientProvider value={api}>
        <ChatProvider>
          <MemoryRouter>
            <ChatScreen />
          </MemoryRouter>
        </ChatProvider>
      </ApiClientProvider>
    </QueryClientProvider>,
  );
  return { api, user: userEvent.setup() };
}

const input = () => screen.getByRole('textbox', { name: 'Message' }) as HTMLInputElement;
const settingsLoaded = () =>
  waitFor(() => expect(screen.getByRole('button', { name: /Dictation language/ })).toBeEnabled());

describe('ChatScreen dictation', () => {
  it('recognizes in the voiceLanguage setting (ka-GE), not navigator.language', async () => {
    const { user } = setup();
    await settingsLoaded();
    await user.click(screen.getByRole('button', { name: 'Dictate' }));
    expect(FakeRecognition.last.lang).toBe('ka-GE');
  });

  it('puts interim and final text in the input and does not send when recognition ends', async () => {
    const { api, user } = setup();
    await settingsLoaded();
    await user.click(screen.getByRole('button', { name: 'Dictate' }));
    act(() => FakeRecognition.last.say('რა ხდება'));
    expect(input().value).toBe('რა ხდება');
    act(() => FakeRecognition.last.say('რა ხდება ბაზარზე', true));
    act(() => FakeRecognition.last.end());
    expect(input().value).toBe('რა ხდება ბაზარზე');
    expect(api.requests).toEqual([]);
  });

  it('the corrected text is sent with Send, as voice input in the dictation language', async () => {
    const { api, user } = setup();
    await settingsLoaded();
    await user.click(screen.getByRole('button', { name: 'Dictate' }));
    act(() => FakeRecognition.last.say('რა ხდება ბაზარზე', true));
    act(() => FakeRecognition.last.end());
    await user.type(input(), '?');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(api.requests).toEqual([
      { message: 'რა ხდება ბაზარზე?', sessionId: undefined, voiceMode: true, voiceLanguage: 'ka-GE' },
    ]);
  });

  it('a typed message is not voice input', async () => {
    const { api, user } = setup();
    await settingsLoaded();
    await user.type(input(), 'hello');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(api.requests[0]).toEqual({ message: 'hello', sessionId: undefined, voiceMode: false });
  });

  it('the EN / ქა toggle switches recognition at once and saves the setting', async () => {
    const { api, user } = setup();
    await settingsLoaded();
    const toggle = screen.getByRole('button', { name: /Dictation language: Georgian/ });
    expect(toggle).toHaveTextContent('ქა');
    await user.click(toggle);
    expect(screen.getByRole('button', { name: /Dictation language: English/ })).toHaveTextContent(
      'EN',
    );
    expect(api.updates).toEqual([{ voiceLanguage: 'en-US' }]);
    await user.click(screen.getByRole('button', { name: 'Dictate' }));
    expect(FakeRecognition.last.lang).toBe('en-US');
  });

  it('shows recognition errors', async () => {
    const { user } = setup();
    await settingsLoaded();
    await user.click(screen.getByRole('button', { name: 'Dictate' }));
    act(() => FakeRecognition.last.fail('not-allowed'));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Allow the microphone for this site in Chrome settings',
    );
  });
});
