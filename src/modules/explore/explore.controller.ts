import type { Request, Response } from 'express';
import type { BookmarkEntityType } from '../../generated/prisma/client.js';
import { UnauthorizedError } from '../../utils/errors.js';
import { sendSuccess } from '../../utils/response.js';
import { exploreService as defaultExploreService, type ExploreService } from './explore.service.js';
import type { CreateBookmarkInput, UpsertExplorationProgressInput } from './explore.types.js';

function requireUserId(req: Request): string {
  const userId = req.user?.userId;
  if (!userId) {
    throw new UnauthorizedError('Authentication required');
  }
  return userId;
}

export class ExploreController {
  constructor(private readonly service: ExploreService = defaultExploreService) {}

  getHome = async (req: Request, res: Response): Promise<void> => {
    const userId = requireUserId(req);
    const home = await this.service.getHome(userId);
    sendSuccess(res, 200, 'Exploration options fetched successfully', home);
  };

  listBookmarks = async (req: Request, res: Response): Promise<void> => {
    const userId = requireUserId(req);
    const query = (req.validated?.query ?? {}) as { entityType?: BookmarkEntityType };
    const bookmarks = await this.service.listBookmarks(userId, query.entityType);
    sendSuccess(res, 200, 'Bookmarks fetched successfully', bookmarks);
  };

  saveBookmark = async (req: Request, res: Response): Promise<void> => {
    const userId = requireUserId(req);
    const input = req.body as CreateBookmarkInput;
    const saved = await this.service.saveBookmark(userId, input);
    sendSuccess(res, 201, 'Bookmark saved successfully', saved);
  };

  removeBookmark = async (req: Request, res: Response): Promise<void> => {
    const userId = requireUserId(req);
    const params = req.validated?.params as { bookmarkId: string };
    await this.service.removeBookmark(userId, params.bookmarkId);
    sendSuccess(res, 200, 'Bookmark removed successfully', { deleted: true });
  };

  getExplorationState = async (req: Request, res: Response): Promise<void> => {
    const userId = requireUserId(req);
    const query = (req.validated?.query ?? {}) as { stage?: string; pillarCode?: string };
    const state = await this.service.getExplorationState(userId, query);
    sendSuccess(res, 200, 'Exploration state fetched successfully', state);
  };

  saveExplorationState = async (req: Request, res: Response): Promise<void> => {
    const userId = requireUserId(req);
    const input = req.body as UpsertExplorationProgressInput;
    const saved = await this.service.saveExplorationState(userId, input);
    sendSuccess(res, 200, 'Exploration state saved successfully', saved);
  };
}
