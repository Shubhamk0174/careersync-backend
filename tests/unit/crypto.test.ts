import { describe, expect, it } from 'vitest';
import {
  generateNumericOtp,
  generateSalt,
  hashOtp,
  hashToken,
  maskEmail,
  maskPhone,
  verifyOtpHash,
} from '../../src/utils/crypto.js';

describe('Crypto utilities', () => {
  it('generates 6-digit numeric OTP codes', () => {
    for (let i = 0; i < 20; i += 1) {
      const otp = generateNumericOtp(6);
      expect(otp).toMatch(/^\d{6}$/);
    }
  });

  it('hashes and verifies OTP bound to salt, channel, target, and secret', () => {
    const otp = '482910';
    const salt = generateSalt();
    const secret = 'test-secret-key-at-least-32-characters-long';
    const hash = hashOtp(otp, salt, 'EMAIL', 'student@example.com', secret);

    expect(hash).not.toContain(otp);
    expect(verifyOtpHash(otp, salt, 'EMAIL', 'student@example.com', secret, hash)).toBe(true);
    expect(verifyOtpHash('000000', salt, 'EMAIL', 'student@example.com', secret, hash)).toBe(false);
    expect(verifyOtpHash(otp, salt, 'PHONE', 'student@example.com', secret, hash)).toBe(false);
    expect(verifyOtpHash(otp, salt, 'EMAIL', 'other@example.com', secret, hash)).toBe(false);
  });

  it('produces deterministic SHA-256 token hashes', () => {
    const token = 'sample.jwt.token';
    const hashA = hashToken(token);
    const hashB = hashToken(token);
    expect(hashA).toBe(hashB);
    expect(hashA).toHaveLength(64);
    expect(hashA).not.toBe(token);
  });

  it('masks email and phone cleanly', () => {
    expect(maskEmail('student@example.com')).toBe('st***@example.com');
    expect(maskPhone('+919876543210')).toBe('+91****210');
  });
});
