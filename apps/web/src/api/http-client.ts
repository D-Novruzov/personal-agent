import {
  actionListSchema,
  actionSchema,
  briefSchema,
  chatRequestSchema,
  createActionRequestSchema,
  deadlineListSchema,
  deadlineSchema,
  healthResponseSchema,
  jobRunListSchema,
  okResponseSchema,
  pushPublicKeySchema,
  pushTestResponseSchema,
  runAlertsResponseSchema,
  runBriefResponseSchema,
  settingsSchema,
  settingsUpdateSchema,
  watchlistSchema,
} from '@agent/contracts';
import type { ZodType } from 'zod';
import type { ChatRequest } from '@agent/contracts';
import type { ApiClient } from './client';
import { SSEDecoder, toChatEvent } from './sse';
import type {
  Action,
  ActionStatus,
  Brief,
  ChatHandlers,
  CreateActionRequest,
  Deadline,
  DeadlineStatus,
  EmailActionPayload,
  HealthResponse,
  PushSubscriptionDto,
  PushTestResponse,
  JobRunDto,
  RunAlertsResponse,
  RunBriefResponse,
  Settings,
  SettingsUpdate,
  WatchlistItem,
} from './types';

const BASE = '/api';

/** Real backend adapter. Every JSON response is validated against the contract. */
export class HttpApiClient implements ApiClient {
  private async getJson<T>(path: string, schema: ZodType<T>): Promise<T> {
    const res = await fetch(`${BASE}${path}`);
    return this.parse(res, schema);
  }

  private async send<T>(
    method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    schema: ZodType<T>,
    body?: unknown,
  ): Promise<T> {
    const res = await fetch(`${BASE}${path}`, {
      method,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return this.parse(res, schema);
  }

  private async parse<T>(res: Response, schema: ZodType<T>): Promise<T> {
    if (!res.ok) throw new Error(`API ${res.status}: ${await res.text()}`);
    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.toLowerCase().includes('json')) {
      throw new Error(
        `API returned ${contentType || 'an unknown content type'} instead of JSON. Confirm the agent API is serving /api.`,
      );
    }
    return schema.parse(await res.json());
  }

  getLatestBrief(): Promise<Brief> {
    return this.getJson('/brief/latest', briefSchema);
  }

  runBrief(): Promise<RunBriefResponse> {
    return this.send('POST', '/brief/run', runBriefResponseSchema);
  }

  runAlerts(): Promise<RunAlertsResponse> {
    return this.send('POST', '/alerts/run', runAlertsResponseSchema);
  }

  getRecentJobs(): Promise<JobRunDto[]> {
    return this.getJson('/jobs/recent', jobRunListSchema);
  }

  async chat(req: ChatRequest, handlers: ChatHandlers, signal?: AbortSignal): Promise<void> {
    const res = await fetch(`${BASE}/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'text/event-stream' },
      body: JSON.stringify(chatRequestSchema.parse(req)),
      signal,
    });
    if (!res.ok || !res.body) {
      handlers.onError(`chat failed: ${res.status}`);
      return;
    }
    const reader = res.body.getReader();
    const textDecoder = new TextDecoder();
    const sse = new SSEDecoder();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      for (const frame of sse.feed(textDecoder.decode(value, { stream: true }))) {
        dispatch(toChatEvent(frame), handlers);
      }
    }
  }

  listActions(status: ActionStatus): Promise<Action[]> {
    return this.getJson(`/actions?status=${status}`, actionListSchema);
  }

  createAction(request: CreateActionRequest): Promise<Action> {
    return this.send('POST', '/actions', actionSchema, createActionRequestSchema.parse(request));
  }

  updateAction(id: string, payload: EmailActionPayload): Promise<Action> {
    return this.send('PATCH', `/actions/${id}`, actionSchema, { payload });
  }

  async approveAction(id: string): Promise<void> {
    await this.send('POST', `/actions/${id}/approve`, okResponseSchema);
  }

  async rejectAction(id: string): Promise<void> {
    await this.send('POST', `/actions/${id}/reject`, okResponseSchema);
  }

  getSettings(): Promise<Settings> {
    return this.getJson('/settings', settingsSchema);
  }

  updateSettings(update: SettingsUpdate): Promise<Settings> {
    return this.send('PUT', '/settings', settingsSchema, settingsUpdateSchema.parse(update));
  }

  getWatchlist(): Promise<WatchlistItem[]> {
    return this.getJson('/watchlist', watchlistSchema);
  }

  addWatchlistItem(item: WatchlistItem): Promise<WatchlistItem[]> {
    return this.send('POST', '/watchlist', watchlistSchema, item);
  }

  removeWatchlistItem(ticker: string): Promise<WatchlistItem[]> {
    return this.send('DELETE', `/watchlist/${encodeURIComponent(ticker)}`, watchlistSchema);
  }

  getDeadlines(): Promise<Deadline[]> {
    return this.getJson('/deadlines', deadlineListSchema);
  }

  updateDeadline(id: string, status: DeadlineStatus): Promise<Deadline> {
    return this.send('PATCH', `/deadlines/${id}`, deadlineSchema, { status });
  }

  async getPushPublicKey(): Promise<string> {
    return (await this.getJson('/push/public-key', pushPublicKeySchema)).publicKey;
  }

  async subscribePush(subscription: PushSubscriptionDto): Promise<void> {
    await this.send('POST', '/push/subscribe', okResponseSchema, subscription);
  }

  testPush(): Promise<PushTestResponse> {
    return this.send('POST', '/push/test', pushTestResponseSchema);
  }

  getHealth(): Promise<HealthResponse> {
    return this.getJson('/health', healthResponseSchema);
  }
}

function dispatch(event: ReturnType<typeof toChatEvent>, handlers: ChatHandlers): void {
  switch (event.type) {
    case 'token':
      handlers.onToken(event.data.text);
      break;
    case 'tool':
      handlers.onTool(event.data.name, event.data.status);
      break;
    case 'done':
      handlers.onDone(event.data.sessionId);
      break;
    case 'error':
      handlers.onError(event.data.message);
      break;
    case 'reset':
      handlers.onReset?.(event.data.message);
      break;
  }
}
