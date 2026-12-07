// Hand-written fakes for unit tests (house style: no mocking library).
import type { Action, ActionRepository, ActionStatus, NewAction } from '@agent/core';

export class FakeActions implements ActionRepository {
  rows = new Map<string, Action>();
  private seq = 0;

  seed(action: Partial<Action> & Pick<Action, 'id'>): Action {
    const row: Action = {
      type: 'SEND_EMAIL',
      account: 'UNIVERSITY',
      payload: {},
      status: 'APPROVED',
      error: null,
      sentMessageId: null,
      createdAt: new Date(),
      decidedAt: new Date(),
      ...action,
    };
    this.rows.set(row.id, row);
    return row;
  }

  async create(data: NewAction): Promise<Action> {
    return this.seed({ id: `a-${++this.seq}`, ...data, status: 'PENDING', decidedAt: null });
  }
  async findById(id: string) {
    return this.rows.get(id) ?? null;
  }
  async listByStatus(status: ActionStatus) {
    return [...this.rows.values()].filter((a) => a.status === status);
  }
  async updateStatus(
    id: string,
    status: ActionStatus,
    opts?: { error?: string | null; sentMessageId?: string | null },
  ) {
    const row = this.rows.get(id);
    if (!row) throw new Error('not found');
    row.status = status;
    if (opts && 'error' in opts) row.error = opts.error ?? null;
    if (opts && 'sentMessageId' in opts) row.sentMessageId = opts.sentMessageId ?? null;
    return row;
  }
  async updatePendingPayload(id: string, payload: unknown) {
    const row = this.rows.get(id);
    if (!row || row.status !== 'PENDING') return null;
    row.payload = payload;
    return row;
  }
  async transition(id: string, from: ActionStatus, to: ActionStatus) {
    const row = this.rows.get(id);
    if (!row || row.status !== from) return null;
    row.status = to;
    return row;
  }
}
