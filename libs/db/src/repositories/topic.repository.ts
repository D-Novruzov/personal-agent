import { Injectable } from '@nestjs/common';
import type { Topic, TopicRepository } from '@agent/core';
import { PrismaService } from '../prisma.service';

@Injectable()
export class PrismaTopicRepository implements TopicRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listEnabled(): Promise<Topic[]> {
    return this.prisma.topic.findMany({ where: { enabled: true }, orderBy: { name: 'asc' } });
  }
}
