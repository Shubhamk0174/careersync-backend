import type { Request, Response } from 'express';
import { sendSuccess } from '../../utils/response.js';
import {
  higherEdService as defaultHigherEdService,
  type HigherEdService,
} from './higherEd.service.js';
import type { ListInstitutionsQuery, ListProgramsQuery } from './higherEd.types.js';

export class HigherEdController {
  constructor(private readonly service: HigherEdService = defaultHigherEdService) {}

  getFilters = async (_req: Request, res: Response): Promise<void> => {
    const filters = await this.service.getFilters();
    res.setHeader('Cache-Control', 'no-store');
    sendSuccess(res, 200, 'Higher education filters fetched successfully', filters);
  };

  listPrograms = async (req: Request, res: Response): Promise<void> => {
    const query = (req.validated?.query ?? {}) as ListProgramsQuery;
    const programs = await this.service.listRootPrograms(req.user?.userId, query.stage);
    res.setHeader('Cache-Control', 'no-store');
    sendSuccess(res, 200, 'Education programs fetched successfully', programs);
  };

  listProgramChildren = async (req: Request, res: Response): Promise<void> => {
    const params = req.validated?.params as { programId: string };
    const query = (req.validated?.query ?? {}) as ListProgramsQuery;
    const data = await this.service.listProgramChildren(
      params.programId,
      req.user?.userId,
      query.stage,
    );
    res.setHeader('Cache-Control', 'no-store');
    sendSuccess(res, 200, 'Program options fetched successfully', data);
  };

  listInstitutions = async (req: Request, res: Response): Promise<void> => {
    const query = req.validated?.query as unknown as ListInstitutionsQuery;
    const result = await this.service.listInstitutions(query);
    sendSuccess(res, 200, 'Institutions fetched successfully', result);
  };

  getInstitutionById = async (req: Request, res: Response): Promise<void> => {
    const params = req.validated?.params as { id: string };
    const detail = await this.service.getInstitutionById(params.id);
    sendSuccess(res, 200, 'Institution details fetched successfully', detail);
  };
}
