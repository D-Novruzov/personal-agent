import { Injectable } from '@nestjs/common';
import type { Action, ActionRepository, ActionStatus, NewAction } from '@agent/core';
import { PrismaService } from '../prisma.service';

type ActionRow = {
  id: string;
  type: Action['type'];
  account: Action['account'];
  payload: unknown;
  status: ActionStatus;
  error: string | null;
  createdAt: Date;
  decidedAt: Date | null;
};

const toDomain = (row: ActionRow): Action => ({
  id: row.id,
  type: row.type,
  account: row.account,
  payload: row.payload,
  status: row.status,
  error: row.error,
  createdAt: row.createdAt,
  decidedAt: row.decidedAt,
});

@Injectable()
export class PrismaActionRepository implements ActionRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(data: NewAction): Promise<Action> {
    const row = await this.prisma.action.create({
      data: { type: data.type, account: data.account, payload: data.payload as never },
    });
    return toDomain(row as ActionRow);
  }

  async findById(id: string): Promise<Action | null> {
    const row = await this.prisma.action.findUnique({ where: { id } });
    return row ? toDomain(row as ActionRow) : null;
  }

  async listByStatus(status: ActionStatus): Promise<Action[]> {
    const rows = await this.prisma.action.findMany({ where: { status } });
    return rows.map((r) => toDomain(r as ActionRow));
  }

  async updateStatus(
    id: string,
    status: ActionStatus,
    opts?: { error?: string | null; decidedAt?: Date },
  ): Promise<Action> {
    const row = await this.prisma.action.update({
      where: { id },
      data: {
        status,
        ...(opts && 'error' in opts ? { error: opts.error } : {}),
        ...(opts?.decidedAt ? { decidedAt: opts.decidedAt } : {}),
      },
    });
    return toDomain(row as ActionRow);
  }

  async transition(id: string, from: ActionStatus, to: ActionStatus): Promise<Action | null> {
    // Conditional update = optimistic lock: only one caller can win.
    const { count } = await this.prisma.action.updateMany({
      where: { id, status: from },
      data: { status: to, decidedAt: new Date() },
    });
    return count === 1 ? this.findById(id) : null;
  }
}
