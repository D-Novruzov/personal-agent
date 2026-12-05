import { describe, expect, it } from 'vitest';
import { readEnvSchema, senderEnvSchema, validateEnv } from './env';

describe('env validation', () => {
  it('rejects a missing DATABASE_URL', () => {
    expect(() => validateEnv(readEnvSchema, {})).toThrowError(/DATABASE_URL/);
    expect(() => validateEnv(senderEnvSchema, {})).toThrowError(/DATABASE_URL/);
  });

  it('accepts a minimal config with only DATABASE_URL', () => {
    const env = validateEnv(readEnvSchema, {
      DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
    });
    expect(env.DATABASE_URL).toContain('postgresql://');
  });
});
