import { describe, expect, it } from 'vitest';
import {
  calculateAge,
  formatDateOnly,
  parseDurationToMs,
  parseUtcDateOnly,
} from '../../src/utils/date.js';

describe('Date utilities', () => {
  it('parses valid YYYY-MM-DD strings as UTC midnight dates', () => {
    const parsed = parseUtcDateOnly('2010-05-15');
    expect(parsed).not.toBeNull();
    expect(formatDateOnly(parsed!)).toBe('2010-05-15');
  });

  it('rejects impossible calendar dates', () => {
    expect(parseUtcDateOnly('2010-02-30')).toBeNull();
    expect(parseUtcDateOnly('2010-13-01')).toBeNull();
    expect(parseUtcDateOnly('not-a-date')).toBeNull();
  });

  it('calculates age accurately before and after birthday', () => {
    const dob = parseUtcDateOnly('2010-06-15')!;
    expect(calculateAge(dob, new Date('2026-06-14T00:00:00.000Z'))).toBe(15);
    expect(calculateAge(dob, new Date('2026-06-15T00:00:00.000Z'))).toBe(16);
  });

  it('parses duration strings accurately', () => {
    expect(parseDurationToMs('15m')).toBe(15 * 60 * 1000);
    expect(parseDurationToMs('7d')).toBe(7 * 24 * 60 * 60 * 1000);
    expect(() => parseDurationToMs('invalid')).toThrow();
  });
});
