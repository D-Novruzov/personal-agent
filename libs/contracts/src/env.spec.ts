import { describe, expect, it } from 'vitest';
import { agentEnvSchema, schedulerEnvSchema, validateEnv } from './env';

const fullAgentEnv = {
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  CLAUDE_CODE_OAUTH_TOKEN: 'x',
  GOOGLE_CLIENT_ID: 'x',
  GOOGLE_CLIENT_SECRET: 'x',
  GMAIL_PERSONAL_READ_REFRESH_TOKEN: 'x',
  GMAIL_UNIVERSITY_READ_REFRESH_TOKEN: 'x',
  GMAIL_PERSONAL_SEND_REFRESH_TOKEN: 'x',
  GMAIL_UNIVERSITY_SEND_REFRESH_TOKEN: 'x',
  FINNHUB_API_KEY: 'x',
};

describe('env validation', () => {
  it('scheduler needs only DATABASE_URL', () => {
    expect(() => validateEnv(schedulerEnvSchema, {})).toThrowError(/DATABASE_URL/);
    expect(validateEnv(schedulerEnvSchema, { DATABASE_URL: 'postgresql://x' }).DATABASE_URL).toBe(
      'postgresql://x',
    );
  });

  it('agent fails fast on any missing credential', () => {
    const { GMAIL_UNIVERSITY_SEND_REFRESH_TOKEN: _omit, ...partial } = fullAgentEnv;
    expect(() => validateEnv(agentEnvSchema, partial)).toThrowError(
      /GMAIL_UNIVERSITY_SEND_REFRESH_TOKEN/,
    );
    expect(() => validateEnv(agentEnvSchema, fullAgentEnv)).not.toThrow();
  });

  it('agent rejects ANTHROPIC_API_KEY', () => {
    expect(() =>
      validateEnv(agentEnvSchema, { ...fullAgentEnv, ANTHROPIC_API_KEY: 'sk-x' }),
    ).toThrowError(/ANTHROPIC_API_KEY must not be set/);
  });

  it('never echoes values in the error message', () => {
    try {
      validateEnv(agentEnvSchema, { ...fullAgentEnv, ANTHROPIC_API_KEY: 'sk-secret-value' });
    } catch (e) {
      expect(String(e)).not.toContain('sk-secret-value');
    }
  });
});

describe('schedulerEnvSchema', () => {
  const base = { DATABASE_URL: 'postgresql://u:p@localhost:5432/db' };

  it('defaults to Asia/Tbilisi, 07:30 brief and 21:00 daily alerts', () => {
    expect(validateEnv(schedulerEnvSchema, { ...base, APP_TZ: '' })).toEqual({
      ...base,
      APP_TZ: 'Asia/Tbilisi',
      MORNING_BRIEF_CRON: '30 7 * * *',
      DAILY_ALERTS_CRON: '0 21 * * *',
    });
  });

  it('reads the old SCHEDULER_TZ name when APP_TZ is unset; APP_TZ wins', () => {
    expect(validateEnv(schedulerEnvSchema, { ...base, SCHEDULER_TZ: 'Europe/Berlin' }).APP_TZ).toBe(
      'Europe/Berlin',
    );
    expect(
      validateEnv(schedulerEnvSchema, { ...base, SCHEDULER_TZ: 'Europe/Berlin', APP_TZ: 'UTC' })
        .APP_TZ,
    ).toBe('UTC');
  });

  it('rejects an unknown time zone', () => {
    expect(() => validateEnv(schedulerEnvSchema, { ...base, APP_TZ: 'Mars/Base' })).toThrow(
      /APP_TZ/,
    );
  });

  it('the agent resolves the same APP_TZ', () => {
    expect(validateEnv(agentEnvSchema, fullAgentEnv).APP_TZ).toBe('Asia/Tbilisi');
  });
});
