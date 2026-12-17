import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { HealthController } from './health.controller.js';
import { healthService, type HealthService } from './health.service.js';

export function createHealthRouter(service: HealthService = healthService): Router {
  const router = Router();
  const controller = new HealthController(service);

  router.get('/', asyncHandler(controller.getHealth));

  return router;
}
