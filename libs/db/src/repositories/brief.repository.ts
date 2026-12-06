import { Injectable } from '@nestjs/common';
import type { Brief, BriefRepository } from '@agent/core';
import { PrismaService } from '../prisma.service';

/** The one and only brief row. */
const LATEST = 'latest';

@Injectable()
export class PrismaBriefRepository implements BriefRepository {
  constructor(private readonly prisma: PrismaService) {}

  async latest(): Promise<Brief | null> {
    const row = await this.prisma.brief.findUnique({ where: { id: LATEST } });
    return row ? { content: row.content, createdAt: row.createdAt } : null;
  }

  async save(content: string): Promise<Brief> {
    const createdAt = new Date();
    const row = await this.prisma.brief.upsert({
      where: { id: LATEST },
      create: { id: LATEST, content, createdAt },
      update: { content, createdAt },
    });
    return { content: row.content, createdAt: row.createdAt };
  }
}
