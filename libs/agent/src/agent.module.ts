import { Module } from '@nestjs/common';
import {
  ACTION_REPOSITORY,
  BRIEF_REPOSITORY,
  DEADLINE_REPOSITORY,
  MAIL_READER,
  MAIL_SENDER,
  MARKET_DATA,
  SETTINGS_REPOSITORY,
  WATCHLIST_REPOSITORY,
} from '@agent/core';
import type { ActionRepository } from '@agent/core';
import { LogNotifier } from './notifier';
import { AgentRunner } from './runner';
import { createToolRegistry, type ToolDeps } from './tools';
import type { ToolRegistry } from './tool-registry';

export const TOOL_REGISTRY = Symbol('ToolRegistry');
export const NOTIFIER = Symbol('Notifier');

/**
 * Wires the agent core. Expects the app to provide (globally) adapters for
 * MAIL_READER, MAIL_SENDER, MARKET_DATA and the repository tokens.
 */
@Module({
  providers: [
    { provide: NOTIFIER, useClass: LogNotifier },
    {
      provide: TOOL_REGISTRY,
      inject: [
        MAIL_READER,
        MAIL_SENDER,
        MARKET_DATA,
        ACTION_REPOSITORY,
        DEADLINE_REPOSITORY,
        WATCHLIST_REPOSITORY,
        SETTINGS_REPOSITORY,
        BRIEF_REPOSITORY,
        NOTIFIER,
      ],
      useFactory: (...d: unknown[]) => {
        const [mail, sender, market, actions, deadlines, watchlist, settings, briefs, notifier] = d;
        return createToolRegistry({
          mail,
          sender,
          market,
          actions,
          deadlines,
          watchlist,
          settings,
          briefs,
          notifier,
        } as ToolDeps);
      },
    },
    {
      provide: AgentRunner,
      inject: [TOOL_REGISTRY, ACTION_REPOSITORY],
      useFactory: (registry: ToolRegistry, actions: ActionRepository) =>
        new AgentRunner(registry, actions, { env: process.env, model: process.env.AGENT_MODEL }),
    },
  ],
  exports: [AgentRunner, TOOL_REGISTRY],
})
export class AgentModule {}
