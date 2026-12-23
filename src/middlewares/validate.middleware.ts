import type { NextFunction, Request, Response } from 'express';
import type { ZodType } from 'zod';
import { ValidationError } from '../utils/errors.js';

interface ValidationTarget {
  body?: unknown;
  query?: unknown;
  params?: unknown;
}

export function validate(schema: ZodType<ValidationTarget>) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse({
      body: req.body,
      query: req.query,
      params: req.params,
    });

    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        field: issue.path.join('.') || 'request',
        message: issue.message,
      }));
      next(new ValidationError('Validation failed', details));
      return;
    }

    if (result.data.body !== undefined) {
      req.body = result.data.body;
    }

    // Express 5 exposes req.query as a read-only getter; store validated query/params on req.validated.
    if (result.data.query !== undefined || result.data.params !== undefined) {
      req.validated = {
        ...(req.validated ?? {}),
        ...(result.data.query !== undefined
          ? { query: result.data.query as Record<string, unknown> }
          : {}),
        ...(result.data.params !== undefined
          ? { params: result.data.params as Record<string, unknown> }
          : {}),
      };
    }

    next();
  };
}
