import pino from 'pino';
import { getEnv } from '../config/env.js';

let cachedLogger: pino.Logger | null = null;

export function getLogger(): pino.Logger {
  if (cachedLogger) {
    return cachedLogger;
  }

  let level: string;
  try {
    const env = getEnv();
    level =
      env.LOG_LEVEL ??
      (env.NODE_ENV === 'test' ? 'silent' : env.NODE_ENV === 'production' ? 'info' : 'debug');
  } catch {
    level = process.env.NODE_ENV === 'test' ? 'silent' : 'info';
  }

  cachedLogger = pino({
    level,
    redact: {
      paths: [
        'req.headers.authorization',
        'req.headers.cookie',
        '*.password',
        '*.otp',
        '*.codeHash',
        '*.tokenHash',
        '*.refreshToken',
        '*.accessToken',
        '*.idToken',
      ],
      censor: '[REDACTED]',
    },
    timestamp: pino.stdTimeFunctions.isoTime,
  });

  return cachedLogger;
}
