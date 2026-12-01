import { request } from './http';
import type { HealthResponse } from '@/shared';

describe('Health (e2e)', () => {
  it('GET /api/health returns ok', async () => {
    const response = await request().get('/api/health').expect(200);
    const body = response.body as HealthResponse;

    expect(body.status).toBe('ok');
    expect(body.integrations).toEqual(
      expect.objectContaining({
        github: expect.any(Boolean) as boolean,
        sonarqube: expect.any(Boolean) as boolean,
        anthropic: expect.any(Boolean) as boolean,
      }),
    );
  });
});
