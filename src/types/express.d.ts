import type { AuthenticatedUser } from '../types/api.types.js';

export interface ValidatedRequestData {
  query?: Record<string, unknown>;
  params?: Record<string, unknown>;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      requestId?: string;
      validated?: ValidatedRequestData;
    }
  }
}

export {};
