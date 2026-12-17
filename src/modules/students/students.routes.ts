import { Router, type RequestHandler } from 'express';
import { authenticate as defaultAuthenticate } from '../../middlewares/auth.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { StudentsController } from './students.controller.js';
import { studentsService, type StudentsService } from './students.service.js';
import { createStudentProfileSchema, updateStudentProfileSchema } from './students.validator.js';

export interface StudentsRouterOptions {
  service?: StudentsService;
  authenticateMiddleware?: RequestHandler;
}

export function createStudentsRouter(options: StudentsRouterOptions = {}): Router {
  const router = Router();
  const controller = new StudentsController(options.service ?? studentsService);
  const authenticate = options.authenticateMiddleware ?? defaultAuthenticate;

  router.use(authenticate);

  router.post(
    '/profile',
    validate(createStudentProfileSchema),
    asyncHandler(controller.createProfile),
  );

  router.get('/profile', asyncHandler(controller.getProfile));

  router.patch(
    '/profile',
    validate(updateStudentProfileSchema),
    asyncHandler(controller.updateProfile),
  );

  router.get('/onboarding-status', asyncHandler(controller.getOnboardingStatus));

  return router;
}
