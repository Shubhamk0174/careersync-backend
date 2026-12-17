import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { HealthService } from '../../src/modules/health/health.service.js';

describe('GET /api/v1/health', () => {
  it('returns 200 with connected status and server timestamp when DB is reachable', async () => {
    const app = createApp({
      healthService: new HealthService(async () => true),
    });

    const response = await request(app).get('/api/v1/health');

    expect(response.status).toBe(200);
    expect(response.headers['x-request-id']).toBeTruthy();
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.body.success).toBe(true);
    expect(response.body.data.status).toBe('ok');
    expect(response.body.data.database).toBe('connected');
    expect(Number.isNaN(Date.parse(response.body.data.timestamp))).toBe(false);
  });

  it('returns 503 with disconnected status when DB check fails', async () => {
    const app = createApp({
      healthService: new HealthService(async () => false),
    });

    const response = await request(app).get('/api/v1/health');

    expect(response.status).toBe(503);
    expect(response.body.success).toBe(false);
    expect(response.body.data.status).toBe('degraded');
    expect(response.body.data.database).toBe('disconnected');
    expect(Number.isNaN(Date.parse(response.body.data.timestamp))).toBe(false);
  });
});
