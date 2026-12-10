import type { AccountKind } from './accounts';
import type {
  Action,
  ActionStatus,
  ActionType,
  Brief,
  Deadline,
  DeadlineSource,
  DeadlineStatus,
  JobRun,
  JobRunStatus,
  Setting,
  PushSubscriptionRecord,
  Topic,
  WatchlistItem,
} from './domain';

export interface NewAction {
  type: ActionType;
  account: AccountKind;
  payload: unknown;
}

export interface ActionRepository {
  create(data: NewAction): Promise<Action>;
  findById(id: string): Promise<Action | null>;
  listByStatus(status: ActionStatus): Promise<Action[]>;
  updateStatus(
    id: string,
    status: ActionStatus,
    opts?: { error?: string | null; decidedAt?: Date; sentMessageId?: string | null },
  ): Promise<Action>;
  /**
   * Atomically move an action from `from` to `to`. Returns null when the row
   * was not in `from` (e.g. a double-click on approve) — no change is made.
   * Only user decisions (APPROVED, REJECTED) set `decidedAt`.
   */
  transition(id: string, from: ActionStatus, to: ActionStatus): Promise<Action | null>;
  /** Replace the payload of a PENDING action. Null when it is not PENDING (or missing). */
  updatePendingPayload(id: string, payload: unknown): Promise<Action | null>;
}

export interface PushSubscriptionRepository {
  /** Insert or refresh the keys of a subscription (endpoint is unique). */
  upsert(sub: Omit<PushSubscriptionRecord, 'createdAt'>): Promise<void>;
  /** True when a row was removed. */
  remove(endpoint: string): Promise<boolean>;
  list(): Promise<PushSubscriptionRecord[]>;
}

export interface NewDeadline {
  title: string;
  dueAt: Date;
  source: DeadlineSource;
  account?: AccountKind | null;
  sourceMsgId?: string | null;
  note?: string | null;
}

export interface DeadlineRepository {
  create(data: NewDeadline): Promise<Deadline>;
  findById(id: string): Promise<Deadline | null>;
  findBySourceMsgId(sourceMsgId: string): Promise<Deadline | null>;
  listOpen(): Promise<Deadline[]>;
  listAll(): Promise<Deadline[]>;
  updateStatus(id: string, status: DeadlineStatus): Promise<Deadline>;
}

export interface NewWatchlistItem {
  ticker: string;
  dropAlertPct?: number | null;
}

export interface WatchlistRepository {
  list(): Promise<WatchlistItem[]>;
  add(item: NewWatchlistItem): Promise<WatchlistItem>;
  remove(ticker: string): Promise<void>;
}

export interface SettingsRepository {
  get(key: string): Promise<Setting | null>;
  set(key: string, value: unknown): Promise<Setting>;
  all(): Promise<Setting[]>;
}

/**
 * Lifecycle of jobs: the scheduler's ticks ({@link ScheduledJob}) and the
 * agent's consumers (named after their queue) each record their own runs.
 */
export interface JobRunRepository {
  start(jobName: string): Promise<JobRun>;
  finish(
    id: string,
    status: Exclude<JobRunStatus, 'RUNNING'>,
    error?: string | null,
    outcome?: string | null,
  ): Promise<JobRun>;
  /** Most recent runs first. */
  recent(limit: number): Promise<JobRun[]>;
  /** Whether `jobName` has a SUCCEEDED run that started at or after `since`. */
  succeededSince(jobName: string, since: Date): Promise<boolean>;
  /** The most recent run of `jobName`, if any. */
  lastRun(jobName: string): Promise<JobRun | null>;
  /**
   * Marks RUNNING runs of `jobNames` that started before `before` as FAILED
   * with `error` (their process died: restart, out of memory). Returns how many.
   */
  failStale(jobNames: readonly string[], before: Date, error: string): Promise<number>;
}

/**
 * One notification per (alert key, local date): AlertSent rows. Keys come
 * from `alertKey(kind, subject)`; `date` is "YYYY-MM-DD" in APP_TZ.
 */
export interface AlertSentRepository {
  /** The subset of `keys` already recorded for `date`. */
  sentOn(keys: readonly string[], date: string): Promise<string[]>;
  /** Records the keys for `date`; already-recorded keys are ignored. */
  record(keys: readonly string[], date: string): Promise<void>;
}

export interface TopicRepository {
  listEnabled(): Promise<Topic[]>;
}

/** Only the latest brief is kept: save() upserts the single row. */
export interface BriefRepository {
  latest(): Promise<Brief | null>;
  save(content: string): Promise<Brief>;
}
