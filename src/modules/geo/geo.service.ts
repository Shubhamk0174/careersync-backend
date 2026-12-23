import { NotFoundError } from '../../utils/errors.js';
import { type GeoRepository, geoRepository } from './geo.repository.js';
import type { DistrictDto, ListRegionsQuery, RegionDto } from './geo.types.js';

export class GeoService {
  constructor(private readonly repository: GeoRepository = geoRepository) {}

  async listRegions(query: ListRegionsQuery = {}): Promise<RegionDto[]> {
    const regions = await this.repository.findRegions(query.type);
    return regions.map((r) => ({
      id: r.id,
      code: r.code,
      slug: r.slug,
      name: r.name,
      regionType: r.regionType,
    }));
  }

  async listDistricts(regionId: string): Promise<DistrictDto[]> {
    const region = await this.repository.findRegionById(regionId);
    if (!region) {
      throw new NotFoundError('State or Union Territory not found', 'REGION_NOT_FOUND');
    }
    const districts = await this.repository.findDistrictsByRegionId(regionId);
    return districts.map((d) => ({
      id: d.id,
      regionId: d.regionId,
      slug: d.slug,
      name: d.name,
    }));
  }
}

export const geoService = new GeoService();
