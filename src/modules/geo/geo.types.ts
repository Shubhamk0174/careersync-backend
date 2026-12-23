import type { RegionType } from '../../generated/prisma/client.js';

export interface RegionDto {
  id: string;
  code: string;
  slug: string;
  name: string;
  regionType: RegionType;
}

export interface DistrictDto {
  id: string;
  regionId: string;
  slug: string;
  name: string;
}

export interface ListRegionsQuery {
  type?: RegionType;
}
