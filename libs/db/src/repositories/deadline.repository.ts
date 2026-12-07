import { Injectable } from '@nestjs/common';
import type { Deadline, DeadlineRepository, DeadlineStatus, NewDeadline } from '@agent/core';
import { PrismaService } from '../prisma.service';

type DeadlineRow = {
  id: string;
  title: string;
  dueAt: Date;
  source: Deadline['source'];
  account: Deadline['account'];
  sourceMsgId: string | null;
  status: DeadlineStatus;
  note: string | null;
};

const toDomain = (row: DeadlineRow): Deadline => ({
  id: row.id,
  title: row.title,
  dueAt: row.dueAt,
  source: row.source,
  account: row.account,
  sourceMsgId: row.sourceMsgId,
  status: row.status,
  note: row.note,
});

@Injectable()
export class PrismaDeadlineRepository implements DeadlineRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(data: NewDeadline): Promise<Deadline> {
    const row = await this.prisma.deadline.create({
      data: {
        title: data.title,
        dueAt: data.dueAt,
        source: data.source,
        account: data.account ?? null,
        sourceMsgId: data.sourceMsgId ?? null,
        note: data.note ?? null,
      },
    });
    return toDomain(row as DeadlineRow);
  }

  async findById(id: string): Promise<Deadline | null> {
    const row = await this.prisma.deadline.findUnique({ where: { id } });
    return row ? toDomain(row as DeadlineRow) : null;
  }

  async findBySourceMsgId(sourceMsgId: string): Promise<Deadline | null> {
    const row = await this.prisma.deadline.findUnique({ where: { sourceMsgId } });
    return row ? toDomain(row as DeadlineRow) : null;
  }

  async listOpen(): Promise<Deadline[]> {
    const rows = await this.prisma.deadline.findMany({ where: { status: 'OPEN' } });
    return rows.map((r) => toDomain(r as DeadlineRow));
  }

  async listAll(): Promise<Deadline[]> {
    const rows = await this.prisma.deadline.findMany({ orderBy: { dueAt: 'asc' } });
    return rows.map((r) => toDomain(r as DeadlineRow));
  }

  async updateStatus(id: string, status: DeadlineStatus): Promise<Deadline> {
    const row = await this.prisma.deadline.update({ where: { id }, data: { status } });
    return toDomain(row as DeadlineRow);
  }
}
