import cors from 'cors';
import express, { type Express, type RequestHandler } from 'express';
import helmetPkg from 'helmet';
import { getEnv } from './config/env.js';
import {
  authenticate as defaultAuthenticate,
  optionalAuthenticate as defaultOptionalAuthenticate,
} from './middlewares/auth.middleware.js';
import { errorHandler } from './middlewares/error.middleware.js';
import { notFoundHandler } from './middlewares/notFound.middleware.js';
import { attachRequestId } from './middlewares/requestId.middleware.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { authService, type AuthService } from './modules/auth/auth.service.js';
import { createCareersRouter } from './modules/careers/careers.routes.js';
import { careersService, type CareersService } from './modules/careers/careers.service.js';
import {
  createExploreRouter,
  createStudentJourneyRouter,
} from './modules/explore/explore.routes.js';
import { exploreService, type ExploreService } from './modules/explore/explore.service.js';
import { createGeoRouter } from './modules/geo/geo.routes.js';
import { geoService, type GeoService } from './modules/geo/geo.service.js';
import { createHealthRouter } from './modules/health/health.routes.js';
import { healthService, type HealthService } from './modules/health/health.service.js';
import { createHigherEdRouter } from './modules/higher-education/higherEd.routes.js';
import {
  higherEdService,
  type HigherEdService,
} from './modules/higher-education/higherEd.service.js';
import {
  createMembershipsRouter,
  createRoadmapsRouter,
} from './modules/memberships/memberships.routes.js';
import {
  membershipsService,
  type MembershipsService,
} from './modules/memberships/memberships.service.js';
import { createStudentsRouter } from './modules/students/students.routes.js';
import { studentsService, type StudentsService } from './modules/students/students.service.js';

export interface AppDependencies {
  healthService?: HealthService;
  authService?: AuthService;
  studentsService?: StudentsService;
  geoService?: GeoService;
  higherEdService?: HigherEdService;
  careersService?: CareersService;
  membershipsService?: MembershipsService;
  exploreService?: ExploreService;
  authenticateMiddleware?: RequestHandler;
  optionalAuthenticateMiddleware?: RequestHandler;
}

export function createApp(deps: AppDependencies = {}): Express {
  const env = getEnv();
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  const helmetMiddleware = (
    typeof helmetPkg === 'function'
      ? helmetPkg
      : (helmetPkg as unknown as { default: () => RequestHandler }).default
  ) as () => RequestHandler;

  app.use(helmetMiddleware());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        if (env.ALLOWED_ORIGINS.includes('*') || env.ALLOWED_ORIGINS.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
    }),
  );

  app.use(attachRequestId);
  // Detached for Vercel serverless compatibility: Pino HTTP logger uses worker_threads / buffered stdout.
  // Original middleware remains intact in src/middlewares/requestContext.middleware.ts (createHttpLogger).

  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: true, limit: '100kb' }));

  const authenticate = deps.authenticateMiddleware ?? defaultAuthenticate;
  const optionalAuthenticate = deps.optionalAuthenticateMiddleware ?? defaultOptionalAuthenticate;

  app.use('/api/v1/health', createHealthRouter(deps.healthService ?? healthService));

  // Detached for Vercel serverless compatibility: in-memory express-rate-limit does not share state across lambdas.
  // Original limiter remains intact in src/middlewares/rateLimit.middleware.ts (apiRateLimiter).
  app.use(
    '/api/v1/auth',
    createAuthRouter({
      service: deps.authService ?? authService,
      optionalAuthenticateMiddleware: optionalAuthenticate,
    }),
  );
  app.use(
    '/api/v1/students',
    createStudentsRouter({
      service: deps.studentsService ?? studentsService,
      authenticateMiddleware: authenticate,
    }),
  );
  app.use(
    '/api/v1/students',
    createStudentJourneyRouter({
      service: deps.exploreService ?? exploreService,
      authenticateMiddleware: authenticate,
    }),
  );
  app.use(
    '/api/v1/geo',
    createGeoRouter({
      service: deps.geoService ?? geoService,
      optionalAuthenticateMiddleware: optionalAuthenticate,
    }),
  );
  app.use(
    '/api/v1/explore',
    createExploreRouter({
      service: deps.exploreService ?? exploreService,
      authenticateMiddleware: authenticate,
    }),
  );
  app.use(
    '/api/v1/higher-education',
    createHigherEdRouter({
      service: deps.higherEdService ?? higherEdService,
      authenticateMiddleware: authenticate,
    }),
  );
  app.use(
    '/api/v1/careers',
    createCareersRouter({
      service: deps.careersService ?? careersService,
      authenticateMiddleware: authenticate,
    }),
  );
  app.use(
    '/api/v1/memberships',
    createMembershipsRouter({
      service: deps.membershipsService ?? membershipsService,
      authenticateMiddleware: authenticate,
      optionalAuthenticateMiddleware: optionalAuthenticate,
    }),
  );
  app.use(
    '/api/v1/roadmaps',
    createRoadmapsRouter({
      service: deps.membershipsService ?? membershipsService,
      authenticateMiddleware: authenticate,
    }),
  );

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

const defaultApp = process.env.NODE_ENV === 'test' ? undefined : createApp();

export default defaultApp as Express;
