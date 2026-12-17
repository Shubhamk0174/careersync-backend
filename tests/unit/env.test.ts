import { describe, expect, it } from 'vitest';
import { parseEnv } from '../../src/config/env.js';

const validBaseEnv = {
  NODE_ENV: 'development',
  PORT: '5000',
  DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/careersync',
  JWT_SECRET: 'super-secure-test-secret-minimum-32-characters',
  JWT_ACCESS_EXPIRES_IN: '15m',
  JWT_REFRESH_EXPIRES_IN: '7d',
  CLIENT_URL: 'http://localhost:3000',
};

describe('Environment configuration validation', () => {
  it('parses valid environment variables with defaults', () => {
    const parsed = parseEnv(validBaseEnv);
    expect(parsed.NODE_ENV).toBe('development');
    expect(parsed.PORT).toBe(5000);
    expect(parsed.ALLOWED_ORIGINS).toEqual(['http://localhost:3000']);
    expect(parsed.OTP_EXPIRES_IN_SECONDS).toBe(300);
  });

  it('parses multiple comma-separated CLIENT_URL origins', () => {
    const parsed = parseEnv({
      ...validBaseEnv,
      CLIENT_URL: 'http://localhost:3000, https://app.careersync.in',
    });
    expect(parsed.ALLOWED_ORIGINS).toEqual(['http://localhost:3000', 'https://app.careersync.in']);
  });

  it('rejects missing DATABASE_URL', () => {
    expect(() =>
      parseEnv({
        ...validBaseEnv,
        DATABASE_URL: '',
      }),
    ).toThrow(/DATABASE_URL/);
  });

  it('rejects short JWT_SECRET', () => {
    expect(() =>
      parseEnv({
        ...validBaseEnv,
        JWT_SECRET: 'too-short',
      }),
    ).toThrow(/JWT_SECRET/);
  });

  it('rejects wildcard CORS origin in production', () => {
    expect(() =>
      parseEnv({
        ...validBaseEnv,
        NODE_ENV: 'production',
        CLIENT_URL: '*',
      }),
    ).toThrow(/wildcard/i);
  });

  it('requires EMAIL_FROM when EMAIL_HOST is configured', () => {
    expect(() =>
      parseEnv({
        ...validBaseEnv,
        EMAIL_HOST: 'smtp.example.com',
        EMAIL_PORT: '587',
      }),
    ).toThrow(/EMAIL_FROM/);
  });

  it('accepts optional DIRECT_URL for pooled Postgres setups and rejects non-Postgres URLs', () => {
    const valid = parseEnv({
      ...validBaseEnv,
      DIRECT_URL: 'postgresql://postgres:pass@aws-0-eu-central-1.pooler.supabase.com:5432/postgres',
    });
    expect(valid.DIRECT_URL).toContain('5432');

    expect(() =>
      parseEnv({
        ...validBaseEnv,
        DIRECT_URL: 'mysql://localhost:3306/db',
      }),
    ).toThrow(/DIRECT_URL/);
  });
});
