import type { Request, Response } from 'express';
import { sendSuccess } from '../../utils/response.js';
import { type GeoService, geoService as defaultGeoService } from './geo.service.js';
import type { ListRegionsQuery } from './geo.types.js';

export class GeoController {
  constructor(private readonly service: GeoService = defaultGeoService) {}

  listRegions = async (req: Request, res: Response): Promise<void> => {
    const query = (req.validated?.query ?? {}) as ListRegionsQuery;
    const regions = await this.service.listRegions(query);
    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=3600');
    sendSuccess(res, 200, 'Regions fetched successfully', regions);
  };

  listDistricts = async (req: Request, res: Response): Promise<void> => {
    const params = req.validated?.params as { regionId: string };
    const districts = await this.service.listDistricts(params.regionId);
    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=3600');
    sendSuccess(res, 200, 'Districts fetched successfully', districts);
  };
}
