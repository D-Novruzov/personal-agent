import { describe, expect, it } from 'vitest';
import { NotFoundException } from '@nestjs/common';
import type { Deadline, DeadlineRepository, DeadlineStatus } from '@agent/core';
import { DeadlinesService } from './deadlines.service';

const ID = '22222222-2222-4222-8222-222222222222';

class FakeDeadlines implements DeadlineRepository {
  rows: Deadline[] = [
    {
      id: ID,
      title: 'Report',
      dueAt: new Date('2026-12-10T12:00:00.000Z'),
      source: 'MANUAL',
      account: null,
      sourceMsgId: null,
      status: 'OPEN',
    },
  ];

  async create(): Promise<Deadline> {
    throw new Error('unused');
  }
  async findById(id: string) {
    return this.rows.find((row) => row.id === id) ?? null;
  }
  async findBySourceMsgId() {
    return null;
  }
  async listOpen() {
    return this.rows.filter((row) => row.status === 'OPEN');
  }
  async listAll() {
    return this.rows;
  }
  async updateStatus(id: string, status: DeadlineStatus) {
    const row = this.rows.find((item) => item.id === id);
    if (!row) throw new Error('not found');
    row.status = status;
    return row;
  }
}

describe('DeadlinesService', () => {
  it('maps persisted status and nullable account without inventing account data', async () => {
    const service = new DeadlinesService(new FakeDeadlines());
    await expect(service.list()).resolves.toEqual([
      {
        id: ID,
        title: 'Report',
        dueAt: '2026-12-10T12:00:00.000Z',
        account: null,
        status: 'UPCOMING',
      },
    ]);
  });

  it('maps API UPCOMING back to the persisted OPEN status', async () => {
    const repo = new FakeDeadlines();
    const service = new DeadlinesService(repo);
    await service.update(ID, { status: 'DONE' });
    await service.update(ID, { status: 'UPCOMING' });
    expect((await repo.findById(ID))?.status).toBe('OPEN');
  });

  it('returns not found for an unknown deadline', async () => {
    const service = new DeadlinesService(new FakeDeadlines());
    await expect(
      service.update('33333333-3333-4333-8333-333333333333', { status: 'DONE' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
