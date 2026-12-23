import type { Request, Response } from 'express';
import { UnauthorizedError } from '../../utils/errors.js';
import { sendSuccess } from '../../utils/response.js';
import {
  membershipsService as defaultMembershipsService,
  type MembershipsService,
} from './memberships.service.js';

function requireUserId(req: Request): string {
  const userId = req.user?.userId;
  if (!userId) {
    throw new UnauthorizedError('Authentication required');
  }
  return userId;
}

export class MembershipsController {
  constructor(private readonly service: MembershipsService = defaultMembershipsService) {}

  listPlans = async (req: Request, res: Response): Promise<void> => {
    const query = (req.validated?.query ?? {}) as { stage?: string };
    const plans = await this.service.listPlans(req.user?.userId, query.stage);
    res.setHeader('Cache-Control', req.user ? 'no-store' : 'public, max-age=300');
    sendSuccess(res, 200, 'Membership plans fetched successfully', plans);
  };

  getMyMembership = async (req: Request, res: Response): Promise<void> => {
    const userId = requireUserId(req);
    const membership = await this.service.getActiveMembership(userId);
    sendSuccess(res, 200, 'Active membership fetched successfully', membership);
  };

  getMyRoadmap = async (req: Request, res: Response): Promise<void> => {
    const userId = requireUserId(req);
    const access = await this.service.getMyRoadmapAccess(userId);
    if (!access.allowed) {
      res.status(403).json({
        success: false,
        error: {
          code: 'PLAN_UPGRADE_REQUIRED',
          message: 'Personal Road Map requires a Silver, Gold, or Diamond membership.',
          details: [
            { field: 'currentTier', message: access.currentTier },
            { field: 'requiredTier', message: access.requiredTier },
            { field: 'plansUrl', message: access.plansUrl },
          ],
        },
        data: {
          currentTier: access.currentTier,
          requiredTier: access.requiredTier,
          plansUrl: access.plansUrl,
          plans: access.plans,
        },
      });
      return;
    }

    sendSuccess(res, 200, 'Personal Road Map access verified', access.workspace);
  };
}
