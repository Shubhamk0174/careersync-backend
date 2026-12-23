import { Router, type RequestHandler } from 'express';
import {
  authenticate as defaultAuthenticate,
  optionalAuthenticate as defaultOptionalAuthenticate,
} from '../../middlewares/auth.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { MembershipsController } from './memberships.controller.js';
import { membershipsService, type MembershipsService } from './memberships.service.js';
import { listPlansSchema } from './memberships.validator.js';

export interface MembershipsRouterOptions {
  service?: MembershipsService;
  authenticateMiddleware?: RequestHandler;
  optionalAuthenticateMiddleware?: RequestHandler;
}

export function createMembershipsRouter(options: MembershipsRouterOptions = {}): Router {
  const router = Router();
  const controller = new MembershipsController(options.service ?? membershipsService);
  const authenticate = options.authenticateMiddleware ?? defaultAuthenticate;
  const optionalAuthenticate = options.optionalAuthenticateMiddleware ?? defaultOptionalAuthenticate;

  router.get(
    '/plans',
    optionalAuthenticate,
    validate(listPlansSchema),
    asyncHandler(controller.listPlans),
  );
  router.get('/me', authenticate, asyncHandler(controller.getMyMembership));

  return router;
}

export function createRoadmapsRouter(options: MembershipsRouterOptions = {}): Router {
  const router = Router();
  const controller = new MembershipsController(options.service ?? membershipsService);
  const authenticate = options.authenticateMiddleware ?? defaultAuthenticate;

  router.use(authenticate);
  router.get('/me', asyncHandler(controller.getMyRoadmap));

  return router;
}
