import type { Request, Response } from 'express';
import { type HealthService, healthService as defaultHealthService } from './health.service.js';

export class HealthController {
  constructor(private readonly service: HealthService = defaultHealthService) {}

  getHealth = async (_req: Request, res: Response): Promise<void> => {
    const health = await this.service.getHealth();
    const isHealthy = health.database === 'connected';

    res.status(isHealthy ? 200 : 503).json({
      success: isHealthy,
      message: isHealthy ? 'Service is healthy' : 'Service degraded: database unreachable',
      data: health,
    });
  };
}
