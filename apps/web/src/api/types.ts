// Re-export the shared contract types so screens/hooks import from one place
// (`@/api/types`) rather than reaching into @agent/contracts directly.
export type {
  Account,
  Brief,
  RunBriefResponse,
  ChatRequest,
  ChatEvent,
  Action,
  ActionStatus,
  ActionType,
  EmailActionPayload,
  UpdateActionRequest,
  Settings,
  WatchlistItem,
  Deadline,
  DeadlineStatus,
  UpdateDeadlineRequest,
  PushSubscription as PushSubscriptionDto,
  PushScreen,
  HealthResponse,
} from '@agent/contracts';

/** Callbacks a caller supplies to consume a streamed chat response. */
export interface ChatHandlers {
  onToken: (text: string) => void;
  onTool: (name: string, status: 'start' | 'done' | 'error') => void;
  onDone: (sessionId: string) => void;
  onError: (message: string) => void;
}
