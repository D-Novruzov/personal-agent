import { Injectable } from '@nestjs/common';
import type { Setting, SettingsRepository } from '@agent/core';
import { PrismaService } from '../prisma.service';

type SettingRow = { key: string; value: unknown; updatedAt: Date };

const toDomain = (row: SettingRow): Setting => ({
  key: row.key,
  value: row.value,
  updatedAt: row.updatedAt,
});

@Injectable()
export class PrismaSettingsRepository implements SettingsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async get(key: string): Promise<Setting | null> {
    const row = await this.prisma.setting.findUnique({ where: { key } });
    return row ? toDomain(row as SettingRow) : null;
  }

  async set(key: string, value: unknown): Promise<Setting> {
    const row = await this.prisma.setting.upsert({
      where: { key },
      create: { key, value: value as never },
      update: { value: value as never },
    });
    return toDomain(row as SettingRow);
  }

  async all(): Promise<Setting[]> {
    const rows = await this.prisma.setting.findMany();
    return rows.map((r) => toDomain(r as SettingRow));
  }
}
