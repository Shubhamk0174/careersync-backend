import crypto from 'node:crypto';
import type { Request } from 'express';
import { pinoHttp } from 'pino-http';
import { getLogger } from '../utils/logger.js';

export { attachRequestId } from './requestId.middleware.js';

export function createHttpLogger() {
  return pinoHttp({
    logger: getLogger(),
    genReqId: (req) => (req as Request).requestId ?? crypto.randomUUID(),
    customSuccessMessage: (req, res) => `${req.method} ${req.url} ${res.statusCode}`,
    customErrorMessage: (req, res, err) =>
      `${req.method} ${req.url} ${res.statusCode} - ${err.message}`,
    customAttributeKeys: {
      req: 'request',
      res: 'response',
      err: 'error',
      responseTime: 'durationMs',
    },
  });
}
