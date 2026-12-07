import { Injectable } from '@nestjs/common';
import type { JobRun, JobRunRepository, JobRunStatus } from '@agent/core';
import { PrismaService } from '../prisma.service';

type JobRunRow = {
  id: string;
  jobName: string;
  startedAt: Date;
  finishedAt: Date | null;
  status: JobRunStatus;
  error: string | null;
};

const toDomain = (row: JobRunRow): JobRun => ({
  id: row.id,
  jobName: row.jobName,
  startedAt: row.startedAt,
  finishedAt: row.finishedAt,
  status: row.status,
  error: row.error,
});

@Injectable()
export class PrismaJobRunRepository implements JobRunRepository {
  constructor(private readonly prisma: PrismaService) {}

  async start(jobName: string): Promise<JobRun> {
    const row = await this.prisma.jobRun.create({ data: { jobName, status: 'RUNNING' } });
    return toDomain(row as JobRunRow);
  }

  async finish(
    id: string,
    status: Exclude<JobRunStatus, 'RUNNING'>,
    error: string | null = null,
  ): Promise<JobRun> {
    const row = await this.prisma.jobRun.update({
      where: { id },
      data: { status, error, finishedAt: new Date() },
    });
    return toDomain(row as JobRunRow);
  }

  async recent(limit: number): Promise<JobRun[]> {
    const rows = await this.prisma.jobRun.findMany({ orderBy: { startedAt: 'desc' }, take: limit });
    return rows.map((r) => toDomain(r as JobRunRow));
  }

  async succeededSince(jobName: string, since: Date): Promise<boolean> {
    const row = await this.prisma.jobRun.findFirst({
      where: { jobName, status: 'SUCCEEDED', startedAt: { gte: since } },
      select: { id: true },
    });
    return row !== null;
  }
}
