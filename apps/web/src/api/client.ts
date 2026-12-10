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
import type { ChatRequest } from '@agent/contracts';

/**
 * The port the whole UI depends on. HttpApiClient is used by the app; the
 * in-memory adapter is retained for tests and explicit development use only.
 *
 * Components must go through hooks that use this interface — never fetch().
 */
export interface ApiClient {
  // Brief
  getLatestBrief(): Promise<Brief>;
  runBrief(): Promise<RunBriefResponse>;

  // Chat (streamed). Returns when the stream ends; `signal` can abort it.
  chat(req: ChatRequest, handlers: ChatHandlers, signal?: AbortSignal): Promise<void>;

  // Approvals
  createAction(request: CreateActionRequest): Promise<Action>;
  listActions(status: ActionStatus): Promise<Action[]>;
  updateAction(id: string, payload: EmailActionPayload): Promise<Action>;
  approveAction(id: string): Promise<void>;
  rejectAction(id: string): Promise<void>;

  // Alerts and job runs
  /** "Run alerts now": queues today's alert check (already-notified items are skipped). */
  runAlerts(): Promise<RunAlertsResponse>;
  /** The last 20 scheduled/background runs, newest first. */
  getRecentJobs(): Promise<JobRunDto[]>;

  // Settings
  getSettings(): Promise<Settings>;
  /** Any subset of the settings; resolves to all of them. */
  updateSettings(update: SettingsUpdate): Promise<Settings>;

  // Watchlist
  getWatchlist(): Promise<WatchlistItem[]>;
  addWatchlistItem(item: WatchlistItem): Promise<WatchlistItem[]>;
  removeWatchlistItem(ticker: string): Promise<WatchlistItem[]>;

  // Deadlines
  getDeadlines(): Promise<Deadline[]>;
  updateDeadline(id: string, status: DeadlineStatus): Promise<Deadline>;

  // Push
  getPushPublicKey(): Promise<string>;
  subscribePush(subscription: PushSubscriptionDto): Promise<void>;
  testPush(): Promise<PushTestResponse>;

  // Health
  getHealth(): Promise<HealthResponse>;
}
