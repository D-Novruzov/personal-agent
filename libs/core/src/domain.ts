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
export type ActionStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'SENT' | 'FAILED';

export interface Action<TPayload = unknown> {
  id: string;
  type: ActionType;
  account: AccountKind;
  payload: TPayload;
  status: ActionStatus;
  error: string | null;
  createdAt: Date;
  decidedAt: Date | null;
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
