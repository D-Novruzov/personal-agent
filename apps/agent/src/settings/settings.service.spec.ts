import { describe, expect, it } from 'vitest';
import type { Setting, SettingsRepository } from '@agent/core';
import { SettingsService } from './settings.service';

class FakeSettings implements SettingsRepository {
  values = new Map<string, Setting>();

  async get(key: string) {
    return this.values.get(key) ?? null;
  }
  async set(key: string, value: unknown) {
    const setting: Setting = { key, value, updatedAt: new Date('2026-12-01T00:00:00.000Z') };
    this.values.set(key, setting);
    return setting;
  }
  async all() {
    return [...this.values.values()];
  }
}

describe('SettingsService', () => {
  it('uses the same code-defined defaults as alert processing when no settings are stored', async () => {
    const service = new SettingsService(new FakeSettings());
    await expect(service.get()).resolves.toEqual({
      alertDropPctDefault: 5,
      deadlineWarningHours: 48,
      deadlineScanDays: 15,
      replyLanguage: 'auto',
      voiceLanguage: 'ka-GE',
    });
  });

  it('persists only settings supported by the runtime', async () => {
    const repo = new FakeSettings();
    const service = new SettingsService(repo);
    const updated = {
      alertDropPctDefault: 6,
      deadlineWarningHours: 36,
      deadlineScanDays: 20,
      replyLanguage: 'ka' as const,
      voiceLanguage: 'en-US' as const,
    };
    await expect(service.update(updated)).resolves.toEqual(updated);
    await expect(service.get()).resolves.toEqual(updated);
    expect(await repo.all()).toHaveLength(5);
  });

  it('a partial update (the chat language toggle) keeps every other setting', async () => {
    const repo = new FakeSettings();
    const service = new SettingsService(repo);
    await service.update({ alertDropPctDefault: 7 });
    const after = await service.update({ voiceLanguage: 'en-US' });
    expect(after).toMatchObject({ alertDropPctDefault: 7, voiceLanguage: 'en-US', replyLanguage: 'auto' });
    expect([...repo.values.keys()].sort()).toEqual(['alertDropPctDefault', 'voiceLanguage']);
  });

  it('rejects an unsupported language', async () => {
    await expect(
      new SettingsService(new FakeSettings()).update({ voiceLanguage: 'fr-FR' } as never),
    ).rejects.toThrow();
  });
});
