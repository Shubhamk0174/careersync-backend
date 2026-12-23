import { getDb, type DbClient } from '../../config/database.js';
import type { District, Region, RegionType } from '../../generated/prisma/client.js';

export class GeoRepository {
  async findRegions(type?: RegionType, db: DbClient = getDb()): Promise<Region[]> {
    return db.region.findMany({
      where: {
        isActive: true,
        ...(type ? { regionType: type } : {}),
      },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  }

  async findRegionById(regionId: string, db: DbClient = getDb()): Promise<Region | null> {
    return db.region.findFirst({
      where: { id: regionId, isActive: true },
    });
  }

  async findDistrictsByRegionId(regionId: string, db: DbClient = getDb()): Promise<District[]> {
    return db.district.findMany({
      where: { regionId, isActive: true },
      orderBy: { name: 'asc' },
    });
  }
}

export const geoRepository = new GeoRepository();
