import { Injectable } from '@nestjs/common';
import type { AlertSentRepository } from '@agent/core';
import { PrismaService } from '../prisma.service';

/** "YYYY-MM-DD" -> the DATE column value (midnight UTC of that calendar date). */
const asDate = (ymd: string) => new Date(`${ymd}T00:00:00Z`);

@Injectable()
export class PrismaAlertSentRepository implements AlertSentRepository {
  constructor(private readonly prisma: PrismaService) {}

  async sentOn(keys: readonly string[], date: string): Promise<string[]> {
    if (keys.length === 0) return [];
    const rows = await this.prisma.alertSent.findMany({
      where: { alertKey: { in: [...keys] }, sentOn: asDate(date) },
      select: { alertKey: true },
    });
    return rows.map((r) => r.alertKey);
  }

  async record(keys: readonly string[], date: string): Promise<void> {
    if (keys.length === 0) return;
    await this.prisma.alertSent.createMany({
      data: keys.map((alertKey) => ({ alertKey, sentOn: asDate(date) })),
      skipDuplicates: true,
    });
  }
}
