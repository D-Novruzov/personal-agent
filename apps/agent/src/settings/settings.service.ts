import { Inject, Injectable } from '@nestjs/common';
import {
  DEFAULT_DEADLINE_SCAN_DAYS,
  DEFAULT_DEADLINE_WARNING_HOURS,
  DEFAULT_DROP_ALERT_PCT,
  SETTINGS_REPOSITORY,
} from '@agent/core';
import type { SettingsRepository } from '@agent/core';
import {
  numberSetting,
  replyLanguageSetting,
  SETTING_KEYS,
  voiceLanguageSetting,
} from '@agent/agent';
import { settingsSchema, settingsUpdateSchema, type Settings, type SettingsUpdate } from '@agent/contracts';

/** GET/PUT /api/settings over the key/value Settings table, with code-defined defaults. */
@Injectable()
export class SettingsService {
  constructor(@Inject(SETTINGS_REPOSITORY) private readonly settings: SettingsRepository) {}

  async get(): Promise<Settings> {
    const s = this.settings;
    const [alertDropPctDefault, deadlineWarningHours, deadlineScanDays, replyLanguage, voiceLanguage] =
      await Promise.all([
        numberSetting(s, SETTING_KEYS.alertDropPctDefault, DEFAULT_DROP_ALERT_PCT),
        numberSetting(s, SETTING_KEYS.deadlineWarningHours, DEFAULT_DEADLINE_WARNING_HOURS),
        numberSetting(s, SETTING_KEYS.deadlineScanDays, DEFAULT_DEADLINE_SCAN_DAYS),
        replyLanguageSetting(s),
        voiceLanguageSetting(s),
      ]);
    return settingsSchema.parse({
      alertDropPctDefault,
      deadlineWarningHours,
      deadlineScanDays,
      replyLanguage,
      voiceLanguage,
    });
  }

  /** Stores the given settings (any subset; the others keep their value) and returns all of them. */
  async update(input: SettingsUpdate): Promise<Settings> {
    const update = settingsUpdateSchema.parse(input);
    for (const key of Object.keys(SETTING_KEYS) as Array<keyof typeof SETTING_KEYS>) {
      const value = update[key];
      if (value !== undefined) await this.settings.set(SETTING_KEYS[key], value);
    }
    return this.get();
  }
}
