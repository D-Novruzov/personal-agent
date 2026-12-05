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
