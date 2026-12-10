// Re-export the shared contract types so screens/hooks import from one place
// (`@/api/types`) rather than reaching into @agent/contracts directly.
export type {
  Account,
  Brief,
  RunBriefResponse,
  RunAlertsResponse,
  JobRunDto,
  ChatRequest,
  ChatEvent,
  CreateActionRequest,
  Action,
  ActionStatus,
  ActionType,
  EmailActionPayload,
  UpdateActionRequest,
  Settings,
  SettingsUpdate,
  ReplyLanguage,
  VoiceLanguage,
  WatchlistItem,
  Deadline,
  DeadlineStatus,
  UpdateDeadlineRequest,
  PushSubscription as PushSubscriptionDto,
  PushScreen,
  PushTestResponse,
  HealthResponse,
} from '@agent/contracts';

/** The agent's display name (the same constant the system prompts use). */
export { AGENT_NAME } from '@agent/contracts';

/** Callbacks a caller supplies to consume a streamed chat response. */
export interface ChatHandlers {
  onToken: (text: string) => void;
  onTool: (name: string, status: 'start' | 'done' | 'error') => void;
  onDone: (sessionId: string) => void;
  onError: (message: string) => void;
  /** The session could not be resumed; the reply continues in a new one. */
  onReset?: (message: string) => void;
}
