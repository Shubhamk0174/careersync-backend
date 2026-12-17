import { checkDatabaseHealth } from '../../config/database.js';

export interface HealthStatus {
  status: 'ok' | 'degraded';
  database: 'connected' | 'disconnected';
  timestamp: string;
}

export class HealthService {
  constructor(private readonly dbHealthCheck: () => Promise<boolean> = checkDatabaseHealth) {}

  async getHealth(): Promise<HealthStatus> {
    const isDatabaseConnected = await this.dbHealthCheck();

    return {
      status: isDatabaseConnected ? 'ok' : 'degraded',
      database: isDatabaseConnected ? 'connected' : 'disconnected',
      timestamp: new Date().toISOString(),
    };
  }
}

export const healthService = new HealthService();
