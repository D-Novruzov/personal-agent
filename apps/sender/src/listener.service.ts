import { Inject, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { EXECUTOR_REGISTRY } from '@agent/core';
import type { ExecutorRegistry } from '@agent/core';
import { Client } from 'pg';

const POLL_INTERVAL_MS = 60_000;

/**
 * Watches for approved actions through Postgres (never via a direct call from
 * another service):
 *   - a dedicated LISTEN connection on the "action_approved" channel (fired by
 *     the DB trigger), and
 *   - a 60s polling fallback in case a NOTIFY is missed (e.g. connection blip).
 *
 * In M1 both paths only log. Later, each notification resolves an executor
 * from the (currently empty) registry and runs the approved action.
 */
@Injectable()
export class ActionListenerService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(ActionListenerService.name);
  private client?: Client;
  private pollTimer?: NodeJS.Timeout;

  constructor(@Inject(EXECUTOR_REGISTRY) private readonly executors: ExecutorRegistry) {}

  async onApplicationBootstrap(): Promise<void> {
    this.client = new Client({ connectionString: process.env.DATABASE_URL });
    await this.client.connect();

    this.client.on('notification', (msg) => {
      this.logger.log(`action_approved notification: ${msg.payload}`);
      // TODO: load the action, resolve this.executors.get(action.type), execute.
    });
    this.client.on('error', (err) => this.logger.error('LISTEN client error', err));

    await this.client.query('LISTEN action_approved');
    this.logger.log(
      `listening on channel "action_approved" (SEND_EMAIL executor registered: ${this.executors.has('SEND_EMAIL')})`,
    );

    this.pollTimer = setInterval(() => {
      this.logger.log('poll (fallback): scanning for APPROVED actions');
      // TODO: ActionRepository.listByStatus('APPROVED') -> execute each.
    }, POLL_INTERVAL_MS);
  }

  async onModuleDestroy(): Promise<void> {
    if (this.pollTimer) clearInterval(this.pollTimer);
    if (this.client) await this.client.end();
  }
}
