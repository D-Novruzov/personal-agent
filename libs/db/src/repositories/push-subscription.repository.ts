import { Injectable } from '@nestjs/common';
import type { PushSubscriptionRecord, PushSubscriptionRepository } from '@agent/core';
import { PrismaService } from '../prisma.service';

@Injectable()
export class PrismaPushSubscriptionRepository implements PushSubscriptionRepository {
  constructor(private readonly prisma: PrismaService) {}

  async upsert(sub: Omit<PushSubscriptionRecord, 'createdAt'>): Promise<void> {
    await this.prisma.pushSubscription.upsert({
      where: { endpoint: sub.endpoint },
      create: sub,
      update: { p256dh: sub.p256dh, auth: sub.auth },
    });
  }

  async remove(endpoint: string): Promise<boolean> {
    const { count } = await this.prisma.pushSubscription.deleteMany({ where: { endpoint } });
    return count > 0;
  }

  async list(): Promise<PushSubscriptionRecord[]> {
    return this.prisma.pushSubscription.findMany({ orderBy: { createdAt: 'asc' } });
  }
}
