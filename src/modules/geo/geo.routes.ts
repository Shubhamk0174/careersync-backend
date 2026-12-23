import { Router, type RequestHandler } from 'express';
import { optionalAuthenticate as defaultOptionalAuthenticate } from '../../middlewares/auth.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { GeoController } from './geo.controller.js';
import { geoService, type GeoService } from './geo.service.js';
import { listDistrictsSchema, listRegionsSchema } from './geo.validator.js';

export interface GeoRouterOptions {
  service?: GeoService;
  optionalAuthenticateMiddleware?: RequestHandler;
}

export function createGeoRouter(options: GeoRouterOptions = {}): Router {
  const router = Router();
  const controller = new GeoController(options.service ?? geoService);
  const optionalAuthenticate = options.optionalAuthenticateMiddleware ?? defaultOptionalAuthenticate;

  router.use(optionalAuthenticate);

  router.get('/regions', validate(listRegionsSchema), asyncHandler(controller.listRegions));
  router.get(
    '/regions/:regionId/districts',
    validate(listDistrictsSchema),
    asyncHandler(controller.listDistricts),
  );

  return router;
}
