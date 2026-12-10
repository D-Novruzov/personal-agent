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
  outcome: string | null;
};

const toDomain = (row: JobRunRow): JobRun => ({
  id: row.id,
  jobName: row.jobName,
  startedAt: row.startedAt,
  finishedAt: row.finishedAt,
  status: row.status,
  error: row.error,
  outcome: row.outcome,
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
    outcome: string | null = null,
  ): Promise<JobRun> {
    const row = await this.prisma.jobRun.update({
      where: { id },
      data: { status, error, outcome, finishedAt: new Date() },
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

  async lastRun(jobName: string): Promise<JobRun | null> {
    const row = await this.prisma.jobRun.findFirst({
      where: { jobName },
      orderBy: { startedAt: 'desc' },
    });
    return row ? toDomain(row as JobRunRow) : null;
  }

  async failStale(jobNames: readonly string[], before: Date, error: string): Promise<number> {
    if (jobNames.length === 0) return 0;
    const { count } = await this.prisma.jobRun.updateMany({
      where: { jobName: { in: [...jobNames] }, status: 'RUNNING', startedAt: { lt: before } },
      data: { status: 'FAILED', error, finishedAt: new Date() },
    });
    return count;
  }
}
