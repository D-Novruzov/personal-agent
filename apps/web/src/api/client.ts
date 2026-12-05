import type {
  Action,
  ActionStatus,
  Brief,
  ChatHandlers,
  Deadline,
  DeadlineStatus,
  EmailActionPayload,
  HealthResponse,
  PushSubscriptionDto,
  RunBriefResponse,
  Settings,
  WatchlistItem,
} from './types';
import type { ChatRequest } from '@agent/contracts';

/**
 * The port the whole UI depends on. Two adapters implement it:
 *   - MockApiClient — in-memory, used by default (VITE_API_MODE=mock)
 *   - HttpApiClient — real fetch + SSE against /api (VITE_API_MODE=http)
 *
 * Swapping backends is therefore a config change, never a code change.
 * Components must go through hooks that use this interface — never fetch().
 */
export interface ApiClient {
  // Brief
  getLatestBrief(): Promise<Brief>;
  runBrief(): Promise<RunBriefResponse>;

  // Chat (streamed). Returns when the stream ends; `signal` can abort it.
  chat(req: ChatRequest, handlers: ChatHandlers, signal?: AbortSignal): Promise<void>;

  // Approvals
  listActions(status: ActionStatus): Promise<Action[]>;
  updateAction(id: string, payload: EmailActionPayload): Promise<Action>;
  approveAction(id: string): Promise<void>;
  rejectAction(id: string): Promise<void>;

  // Settings
  getSettings(): Promise<Settings>;
  updateSettings(settings: Settings): Promise<Settings>;

  // Watchlist
  getWatchlist(): Promise<WatchlistItem[]>;
  addWatchlistItem(item: WatchlistItem): Promise<WatchlistItem[]>;
  removeWatchlistItem(ticker: string): Promise<WatchlistItem[]>;

  // Deadlines
  getDeadlines(): Promise<Deadline[]>;
  updateDeadline(id: string, status: DeadlineStatus): Promise<Deadline>;

  // Push
  subscribePush(subscription: PushSubscriptionDto): Promise<void>;

  // Health
  getHealth(): Promise<HealthResponse>;
}
