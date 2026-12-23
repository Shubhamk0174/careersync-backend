import { Router, type RequestHandler } from 'express';
import { authenticate as defaultAuthenticate } from '../../middlewares/auth.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { HigherEdController } from './higherEd.controller.js';
import { higherEdService, type HigherEdService } from './higherEd.service.js';
import {
  institutionDetailParamsSchema,
  listInstitutionsSchema,
  listProgramsSchema,
  programChildrenParamsSchema,
} from './higherEd.validator.js';

export interface HigherEdRouterOptions {
  service?: HigherEdService;
  authenticateMiddleware?: RequestHandler;
}

export function createHigherEdRouter(options: HigherEdRouterOptions = {}): Router {
  const router = Router();
  const controller = new HigherEdController(options.service ?? higherEdService);
  const authenticate = options.authenticateMiddleware ?? defaultAuthenticate;

  router.use(authenticate);

  router.get('/filters', asyncHandler(controller.getFilters));
  router.get('/programs', validate(listProgramsSchema), asyncHandler(controller.listPrograms));
  router.get(
    '/programs/:programId/children',
    validate(programChildrenParamsSchema),
    asyncHandler(controller.listProgramChildren),
  );
  router.get(
    '/institutions',
    validate(listInstitutionsSchema),
    asyncHandler(controller.listInstitutions),
  );
  router.get(
    '/institutions/:id',
    validate(institutionDetailParamsSchema),
    asyncHandler(controller.getInstitutionById),
  );

  return router;
}
