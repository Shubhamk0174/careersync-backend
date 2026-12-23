import type { Request, Response } from 'express';
import { sendSuccess } from '../../utils/response.js';
import { careersService as defaultCareersService, type CareersService } from './careers.service.js';

export class CareersController {
  constructor(private readonly service: CareersService = defaultCareersService) {}

  listRootNodes = async (req: Request, res: Response): Promise<void> => {
    const query = (req.validated?.query ?? {}) as { stage?: string };
    const nodes = await this.service.listRootNodes(req.user?.userId, query.stage);
    res.setHeader('Cache-Control', 'no-store');
    sendSuccess(res, 200, 'Career options fetched successfully', nodes);
  };

  getNodeBySlug = async (req: Request, res: Response): Promise<void> => {
    const params = req.validated?.params as { slug: string };
    const query = (req.validated?.query ?? {}) as { stage?: string };
    const node = await this.service.getNodeBySlug(params.slug, req.user?.userId, query.stage);
    res.setHeader('Cache-Control', 'no-store');
    sendSuccess(res, 200, 'Career option fetched successfully', node);
  };

  getNodeDetails = async (req: Request, res: Response): Promise<void> => {
    const params = req.validated?.params as { slug: string };
    const query = (req.validated?.query ?? {}) as { stage?: string };
    const details = await this.service.getNodeDetails(params.slug, req.user?.userId, query.stage);
    res.setHeader('Cache-Control', 'no-store');
    sendSuccess(res, 200, 'Career details fetched successfully', details);
  };

  getRoleBySlug = async (req: Request, res: Response): Promise<void> => {
    const params = req.validated?.params as { slug: string };
    const role = await this.service.getRoleBySlug(params.slug);
    res.setHeader('Cache-Control', 'no-store');
    sendSuccess(res, 200, 'Career role fetched successfully', role);
  };

  listExams = async (req: Request, res: Response): Promise<void> => {
    const query = (req.validated?.query ?? {}) as { q?: string; minEntryStage?: string };
    const exams = await this.service.listExams(query);
    res.setHeader('Cache-Control', 'no-store');
    sendSuccess(res, 200, 'Competitive exams fetched successfully', exams);
  };
}
