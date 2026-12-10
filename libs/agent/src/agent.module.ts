import { resolve } from 'node:path';
import { Module } from '@nestjs/common';
import {
  ACTION_REPOSITORY,
  ALERT_SENT_REPOSITORY,
  BRIEF_REPOSITORY,
  DEFAULT_DEADLINE_SCAN_DAYS,
  DEFAULT_TIME_ZONE,
  DEADLINE_REPOSITORY,
  MAIL_READER,
  MAIL_SENDER,
  MARKET_DATA,
  NOTIFIER,
  SETTINGS_REPOSITORY,
  WATCHLIST_REPOSITORY,
} from '@agent/core';
import type { ActionRepository, SettingsRepository } from '@agent/core';
import { AgentOptions, type AgentOptionsConfig, type Fact } from './agent-options';
import { replyLanguageSetting } from './language';
import type { ToolRegistry } from './tool-registry';
import {
  createToolRegistry,
  MEMORY_PREFIX,
  numberSetting,
  SETTING_KEYS,
  type ToolDeps,
} from './tools';

export const TOOL_REGISTRY = Symbol('ToolRegistry');

/** Model alias for scheduled runs and the researcher unless overridden (AGENT_MODEL_SCHEDULED / _RESEARCHER). */
export const DEFAULT_SCHEDULED_MODEL = 'sonnet';

/** Remembered facts (remember tool) for the per-run <facts> block. */
export async function loadFacts(settings: SettingsRepository): Promise<Fact[]> {
  return (await settings.all())
    .filter((s) => s.key.startsWith(MEMORY_PREFIX))
    .map((s) => ({ key: s.key.slice(MEMORY_PREFIX.length), value: String(s.value) }));
}

/** APP_TZ (or its old name SCHEDULER_TZ), as resolved by the env schema. */
export const appTimeZone = (env: NodeJS.ProcessEnv): string =>
  env.APP_TZ || env.SCHEDULER_TZ || DEFAULT_TIME_ZONE;

/** Options config from the (zod-validated) environment. */
export function agentConfigFromEnv(
  env: NodeJS.ProcessEnv,
  settings: SettingsRepository,
): AgentOptionsConfig {
  // Empty strings (e.g. `AGENT_MODEL=` in an env file) count as unset.
  const get = (name: string) => env[name] || undefined;
  return {
    env,
    // Docker: AGENT_HOME=/app/agent-home. Local dev: the repo copy.
    agentHome: get('AGENT_HOME') ?? resolve(process.cwd(), 'apps', 'agent', 'agent-home'),
    models: {
      chat: get('AGENT_MODEL_CHAT') ?? get('AGENT_MODEL'),
      // Scheduled runs (brief, alerts) and the researcher default to Sonnet.
      scheduled: get('AGENT_MODEL_SCHEDULED') ?? DEFAULT_SCHEDULED_MODEL,
      'execute-action': get('AGENT_MODEL_EXECUTE_ACTION') ?? get('AGENT_MODEL'),
      researcher: get('AGENT_MODEL_RESEARCHER') ?? DEFAULT_SCHEDULED_MODEL,
    },
    facts: () => loadFacts(settings),
    deadlineScanDays: () =>
      numberSetting(settings, SETTING_KEYS.deadlineScanDays, DEFAULT_DEADLINE_SCAN_DAYS),
    replyLanguage: () => replyLanguageSetting(settings),
  };
}

/**
 * Wires the agent core. Expects the app to provide (globally) adapters for
 * MAIL_READER, MAIL_SENDER, MARKET_DATA, NOTIFIER and the repository tokens
 * (incl. ALERT_SENT_REPOSITORY).
 */
@Module({
  providers: [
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
        ALERT_SENT_REPOSITORY,
      ],
      useFactory: (...d: unknown[]) => {
        const [
          mail,
          sender,
          market,
          actions,
          deadlines,
          watchlist,
          settings,
          briefs,
          notifier,
          alertsSent,
        ] = d;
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
          alertsSent,
          timeZone: appTimeZone(process.env),
        } as ToolDeps);
      },
    },
    {
      provide: AgentOptions,
      inject: [TOOL_REGISTRY, ACTION_REPOSITORY, SETTINGS_REPOSITORY],
      useFactory: (
        registry: ToolRegistry,
        actions: ActionRepository,
        settings: SettingsRepository,
      ) => new AgentOptions(registry, actions, agentConfigFromEnv(process.env, settings)),
    },
  ],
  exports: [AgentOptions, TOOL_REGISTRY],
})
export class AgentModule {}
