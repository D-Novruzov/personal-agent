import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { DEADLINE_REPOSITORY } from '@agent/core';
import type { Deadline as DomainDeadline, DeadlineRepository } from '@agent/core';
import {
  deadlineListSchema,
  deadlineSchema,
  updateDeadlineRequestSchema,
  type Deadline,
  type UpdateDeadlineRequest,
} from '@agent/contracts';

function toDto(deadline: DomainDeadline): Deadline {
  return deadlineSchema.parse({
    id: deadline.id,
    title: deadline.title,
    dueAt: deadline.dueAt.toISOString(),
    account: deadline.account,
    status: deadline.status === 'OPEN' ? 'UPCOMING' : deadline.status,
    note: deadline.note,
  });
}

@Injectable()
export class DeadlinesService {
  constructor(@Inject(DEADLINE_REPOSITORY) private readonly deadlines: DeadlineRepository) {}

  async list(): Promise<Deadline[]> {
    return deadlineListSchema.parse((await this.deadlines.listAll()).map(toDto));
  }

  async update(id: string, request: UpdateDeadlineRequest): Promise<Deadline> {
    const parsed = updateDeadlineRequestSchema.parse(request);
    if (!(await this.deadlines.findById(id))) {
      throw new NotFoundException(`deadline ${id} not found`);
    }
    const status = parsed.status === 'UPCOMING' ? 'OPEN' : parsed.status;
    return toDto(await this.deadlines.updateStatus(id, status));
  }
}
