import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { UserRole } from '../generated/prisma/client.js';
import { authRepository, type UserAuthStatus } from '../modules/auth/auth.repository.js';
import { tokenService } from '../modules/auth/token.service.js';
import { ForbiddenError, UnauthorizedError } from '../utils/errors.js';

export type FindUserAuthStatusFn = (userId: string) => Promise<UserAuthStatus | null>;

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header) {
    return null;
  }

  const [scheme, token, ...rest] = header.trim().split(/\s+/);
  if (scheme !== 'Bearer' || !token || rest.length > 0) {
    throw new UnauthorizedError('Invalid Authorization header format', 'INVALID_AUTH_HEADER');
  }

  return token;
}

export function createAuthMiddlewares(
  findUserAuthStatus: FindUserAuthStatusFn = (id) => authRepository.findUserAuthStatusById(id),
): {
  authenticate: RequestHandler;
  optionalAuthenticate: RequestHandler;
} {
  async function resolveUser(token: string) {
    const payload = tokenService.verifyAccessToken(token);
    const user = await findUserAuthStatus(payload.userId);

    if (!user) {
      throw new UnauthorizedError('User account not found', 'USER_NOT_FOUND');
    }

    if (!user.isActive) {
      throw new ForbiddenError('Account is deactivated', 'ACCOUNT_INACTIVE');
    }

    if (user.role !== UserRole.STUDENT) {
      throw new ForbiddenError('Unsupported user role', 'FORBIDDEN');
    }

    return {
      userId: user.id,
      role: 'STUDENT' as const,
      tokenId: payload.tokenId,
    };
  }

  const authenticate: RequestHandler = async (
    req: Request,
    _res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const token = extractBearerToken(req);
      if (!token) {
        throw new UnauthorizedError('Access token is required', 'MISSING_TOKEN');
      }

      req.user = await resolveUser(token);
      next();
    } catch (error) {
      next(error);
    }
  };

  const optionalAuthenticate: RequestHandler = async (
    req: Request,
    _res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      if (!req.headers.authorization) {
        next();
        return;
      }

      const token = extractBearerToken(req);
      if (token) {
        req.user = await resolveUser(token);
      }
      next();
    } catch (error) {
      next(error);
    }
  };

  return { authenticate, optionalAuthenticate };
}

export const { authenticate, optionalAuthenticate } = createAuthMiddlewares();
