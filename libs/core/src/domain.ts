import type { AccountKind } from './accounts';

// Plain domain entities + enums. These are intentionally decoupled from
// Prisma's generated types: libs/db maps rows <-> these shapes so the rest
// of the system never imports the ORM.

export type DeadlineSource = 'EMAIL' | 'MANUAL';
export type DeadlineStatus = 'OPEN' | 'DONE' | 'DISMISSED';

export interface Deadline {
  id: string;
  title: string;
  dueAt: Date;
  source: DeadlineSource;
  account: AccountKind | null;
  sourceMsgId: string | null;
  status: DeadlineStatus;
  /** E.g. "time uncertain: 18:00 vs 20:00" when sources disagree. */
  note: string | null;
}

export type ActionType = 'SEND_EMAIL';
/**
 * PENDING -> APPROVED (user) -> SENDING (sendGuard claim, atomic) -> SENT | FAILED.
 * UNKNOWN: the send was claimed but its outcome was never recorded (check the Sent folder).
 * Nothing moves an action back; a send is never retried automatically.
 */
export type ActionStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'SENDING'
  | 'SENT'
  | 'FAILED'
  | 'UNKNOWN';

export interface Action<TPayload = unknown> {
  id: string;
  type: ActionType;
  account: AccountKind;
  payload: TPayload;
  status: ActionStatus;
  error: string | null;
  /** Gmail message id once SENT. */
  sentMessageId: string | null;
  createdAt: Date;
  decidedAt: Date | null;
}

export interface PushSubscriptionRecord {
  endpoint: string;
  p256dh: string;
  auth: string;
  createdAt: Date;
}

export interface Setting<TValue = unknown> {
  key: string;
  value: TValue;
  updatedAt: Date;
}

export interface WatchlistItem {
  ticker: string;
  dropAlertPct: number | null;
  addedAt: Date;
}

export type JobRunStatus = 'RUNNING' | 'SUCCEEDED' | 'FAILED';

export interface JobRun {
  id: string;
  jobName: string;
  startedAt: Date;
  finishedAt: Date | null;
  status: JobRunStatus;
  error: string | null;
  /**
   * What the run produced, one line: for a tick what it enqueued ("enqueued
   * run-brief", "skipped: already ran today"), for an agent run its
   * notification outcome ("sent to 1 device(s)", "nothing to notify", "push failed: …").
   */
  outcome: string | null;
}

/**
 * A brief topic — first-class config, not code. The morning brief iterates
 * over enabled topics; adding a row adds a section with no code change.
 */
export interface Topic {
  id: string;
  name: string;
  enabled: boolean;
  /** Skill(s) the agent should use for this topic, e.g. "stock-research". */
  skill: string;
  /** Free-text guidance appended to the run prompt for this topic. */
  instructions: string;
  /** Full MCP tool names (e.g. "mcp__agent__get_quote") this topic may use. */
  allowedTools: string[];
  createdAt: Date;
  updatedAt: Date;
}

/** The latest brief. Only one row is ever kept (upserted). */
export interface Brief {
  content: string;
  createdAt: Date;
}
