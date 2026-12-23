import { Router, type RequestHandler } from 'express';
import { authenticate as defaultAuthenticate } from '../../middlewares/auth.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { ExploreController } from './explore.controller.js';
import { exploreService, type ExploreService } from './explore.service.js';
import {
  createBookmarkSchema,
  deleteBookmarkSchema,
  getExplorationStateSchema,
  listBookmarksSchema,
  upsertExplorationStateSchema,
} from './explore.validator.js';

export interface ExploreRouterOptions {
  service?: ExploreService;
  authenticateMiddleware?: RequestHandler;
}

export function createExploreRouter(options: ExploreRouterOptions = {}): Router {
  const router = Router();
  const controller = new ExploreController(options.service ?? exploreService);
  const authenticate = options.authenticateMiddleware ?? defaultAuthenticate;

  router.use(authenticate);
  router.get('/home', asyncHandler(controller.getHome));

  return router;
}

export function createStudentJourneyRouter(options: ExploreRouterOptions = {}): Router {
  const router = Router();
  const controller = new ExploreController(options.service ?? exploreService);
  const authenticate = options.authenticateMiddleware ?? defaultAuthenticate;

  router.use(authenticate);

  router.get('/bookmarks', validate(listBookmarksSchema), asyncHandler(controller.listBookmarks));
  router.post('/bookmarks', validate(createBookmarkSchema), asyncHandler(controller.saveBookmark));
  router.delete(
    '/bookmarks/:bookmarkId',
    validate(deleteBookmarkSchema),
    asyncHandler(controller.removeBookmark),
  );

  router.get(
    '/exploration-state',
    validate(getExplorationStateSchema),
    asyncHandler(controller.getExplorationState),
  );
  router.put(
    '/exploration-state',
    validate(upsertExplorationStateSchema),
    asyncHandler(controller.saveExplorationState),
  );

  return router;
}
