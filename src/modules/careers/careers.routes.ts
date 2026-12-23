import { Router, type RequestHandler } from 'express';
import { authenticate as defaultAuthenticate } from '../../middlewares/auth.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { CareersController } from './careers.controller.js';
import { careersService, type CareersService } from './careers.service.js';
import {
  careerSlugParamsSchema,
  listCareerNodesSchema,
  listExamsSchema,
} from './careers.validator.js';

export interface CareersRouterOptions {
  service?: CareersService;
  authenticateMiddleware?: RequestHandler;
}

export function createCareersRouter(options: CareersRouterOptions = {}): Router {
  const router = Router();
  const controller = new CareersController(options.service ?? careersService);
  const authenticate = options.authenticateMiddleware ?? defaultAuthenticate;

  router.use(authenticate);

  router.get('/nodes', validate(listCareerNodesSchema), asyncHandler(controller.listRootNodes));
  router.get(
    '/nodes/:slug',
    validate(careerSlugParamsSchema),
    asyncHandler(controller.getNodeBySlug),
  );
  router.get(
    '/nodes/:slug/details',
    validate(careerSlugParamsSchema),
    asyncHandler(controller.getNodeDetails),
  );
  router.get(
    '/roles/:slug',
    validate(careerSlugParamsSchema),
    asyncHandler(controller.getRoleBySlug),
  );
  router.get('/exams', validate(listExamsSchema), asyncHandler(controller.listExams));

  return router;
}
