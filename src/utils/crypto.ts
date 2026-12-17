import crypto from 'node:crypto';

export function generateNumericOtp(length = 6): string {
  const min = 10 ** (length - 1);
  const max = 10 ** length;
  return crypto.randomInt(min, max).toString();
}

export function generateSalt(bytes = 16): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export function hashOtp(
  otp: string,
  salt: string,
  channel: 'EMAIL' | 'PHONE',
  target: string,
  secret: string,
): string {
  return crypto
    .createHmac('sha256', secret)
    .update(`${channel}:${target}:${salt}:${otp}`)
    .digest('hex');
}

export function verifyOtpHash(
  otp: string,
  salt: string,
  channel: 'EMAIL' | 'PHONE',
  target: string,
  secret: string,
  expectedHash: string,
): boolean {
  const actualHash = hashOtp(otp, salt, channel, target, secret);
  const actualBuffer = Buffer.from(actualHash, 'hex');
  const expectedBuffer = Buffer.from(expectedHash, 'hex');

  if (actualBuffer.length !== expectedBuffer.length) {
    return false;
  }

  return crypto.timingSafeEqual(actualBuffer, expectedBuffer);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function maskEmail(email: string): string {
  const [localPart, domain] = email.split('@');
  if (!localPart || !domain) {
    return '***';
  }
  if (localPart.length <= 2) {
    return `${localPart[0] ?? '*'}***@${domain}`;
  }
  return `${localPart.slice(0, 2)}***@${domain}`;
}

export function maskPhone(phone: string): string {
  if (phone.length <= 4) {
    return '***';
  }
  return `${phone.slice(0, 3)}****${phone.slice(-3)}`;
}
