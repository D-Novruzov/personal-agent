import { describe, expect, it } from 'vitest';
import { ConflictException, NotFoundException } from '@nestjs/common';
import type { Action, ActionRepository, ActionStatus, JobQueue, NewAction } from '@agent/core';
import { JOB_NAMES } from '@agent/queue';
import { ActionsController } from './actions.controller';
import { ActionsService } from './actions.service';

const ID = '22222222-2222-4222-8222-222222222222';

class FakeActions implements ActionRepository {
  rows = new Map<string, Action>();
  constructor(status: ActionStatus = 'PENDING') {
    this.rows.set(ID, {
      id: ID,
      type: 'SEND_EMAIL',
      account: 'PERSONAL',
      payload: { to: ['dana@acme-careers.com'], subject: 's', body: 'b' },
      status,
      error: null,
      createdAt: new Date(),
      decidedAt: null,
    });
  }
  async create(data: NewAction): Promise<Action> {
    const row: Action = {
      id: '33333333-3333-4333-8333-333333333333',
      type: data.type,
      account: data.account,
      payload: data.payload,
      status: 'PENDING',
      error: null,
      createdAt: new Date(),
      decidedAt: null,
    };
    this.rows.set(row.id, row);
    return row;
  }
  async findById(id: string) {
    return this.rows.get(id) ?? null;
  }
  async listByStatus(status: ActionStatus) {
    return [...this.rows.values()].filter((a) => a.status === status);
  }
  async updateStatus(): Promise<Action> {
    throw new Error('unused');
  }
  async transition(id: string, from: ActionStatus, to: ActionStatus) {
    const row = this.rows.get(id);
    if (!row || row.status !== from) return null;
    row.status = to;
    return row;
  }
}

class FakeQueue implements JobQueue {
  jobs: Array<{ name: string; payload: unknown }> = [];
  async enqueue<T>(name: string, payload: T) {
    this.jobs.push({ name, payload });
    return `job-${this.jobs.length}`;
  }
  async schedule(): Promise<void> {}
}

function setup(status?: ActionStatus) {
  const actions = new FakeActions(status);
  const queue = new FakeQueue();
  const controller = new ActionsController(new ActionsService(actions, queue));
  return { actions, queue, controller };
}

describe('POST /actions', () => {
  it('creates a PENDING draft without enqueuing a send', async () => {
    const { actions, queue, controller } = setup();
    const created = await controller.create({
      account: 'UNIVERSITY',
      payload: { to: ['professor@uni.example.edu'], subject: 'Re: Project', body: 'Thanks.' },
    });
    expect(created.status).toBe('PENDING');
    expect(created.account).toBe('UNIVERSITY');
    expect(queue.jobs).toHaveLength(0);
    expect(await actions.findById(created.id)).toMatchObject({ status: 'PENDING' });
  });

  it('rejects invalid email payloads', async () => {
    const { controller, queue } = setup();
    await expect(
      controller.create({
        account: 'PERSONAL',
        payload: { to: ['not-an-email'], subject: 's', body: 'b' },
      }),
    ).rejects.toThrow();
    expect(queue.jobs).toHaveLength(0);
  });
});

describe('POST /actions/:id/approve', () => {
  it('marks the action APPROVED and enqueues exactly one execute-approved-action job', async () => {
    const { actions, queue, controller } = setup();
    await expect(controller.approve(ID)).resolves.toEqual({ ok: true });
    expect((await actions.findById(ID))!.status).toBe('APPROVED');
    expect(queue.jobs).toEqual([
      { name: JOB_NAMES.EXECUTE_APPROVED_ACTION, payload: { actionId: ID } },
    ]);
  });

  it('a second approve is a conflict and enqueues nothing more', async () => {
    const { queue, controller } = setup();
    await controller.approve(ID);
    await expect(controller.approve(ID)).rejects.toBeInstanceOf(ConflictException);
    expect(queue.jobs).toHaveLength(1);
  });

  it('unknown ids are 404 and enqueue nothing', async () => {
    const { queue, controller } = setup();
    await expect(controller.approve('33333333-3333-4333-8333-333333333333')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(queue.jobs).toHaveLength(0);
  });

  it('reject never enqueues a job', async () => {
    const { actions, queue, controller } = setup();
    await controller.reject(ID);
    expect((await actions.findById(ID))!.status).toBe('REJECTED');
    expect(queue.jobs).toHaveLength(0);
  });
});
