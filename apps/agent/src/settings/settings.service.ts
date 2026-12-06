import { Inject, Injectable } from '@nestjs/common';
import {
  DEFAULT_DEADLINE_WARNING_HOURS,
  DEFAULT_DROP_ALERT_PCT,
  SETTINGS_REPOSITORY,
} from '@agent/core';
import type { SettingsRepository } from '@agent/core';
import { settingsSchema, type Settings } from '@agent/contracts';

const SETTING_KEYS = {
  alertDropPctDefault: 'alertDropPctDefault',
  deadlineWarningHours: 'deadlineWarningHours',
} as const;

@Injectable()
export class SettingsService {
  constructor(@Inject(SETTINGS_REPOSITORY) private readonly settings: SettingsRepository) {}

  async get(): Promise<Settings> {
    const [alertDropPctDefault, deadlineWarningHours] = await Promise.all([
      this.settings.get(SETTING_KEYS.alertDropPctDefault),
      this.settings.get(SETTING_KEYS.deadlineWarningHours),
    ]);
    return settingsSchema.parse({
      alertDropPctDefault:
        typeof alertDropPctDefault?.value === 'number'
          ? alertDropPctDefault.value
          : DEFAULT_DROP_ALERT_PCT,
      deadlineWarningHours:
        typeof deadlineWarningHours?.value === 'number'
          ? deadlineWarningHours.value
          : DEFAULT_DEADLINE_WARNING_HOURS,
    });
  }

  async update(input: Settings): Promise<Settings> {
    const settings = settingsSchema.parse(input);
    await this.settings.set(SETTING_KEYS.alertDropPctDefault, settings.alertDropPctDefault);
    await this.settings.set(SETTING_KEYS.deadlineWarningHours, settings.deadlineWarningHours);
    return settings;
  }
}
