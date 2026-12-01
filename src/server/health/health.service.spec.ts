import type { ConfigService } from '../config/config';
import type { Env } from '../config/env.validation';
import { HealthService } from './health.service';

describe('HealthService', () => {
  // Stub instead of a real ConfigService so the developer's .env can't leak in.
  const createService = (env: Record<string, string | undefined>) =>
    new HealthService({ get: (key: string) => env[key] } as unknown as ConfigService<Env>);

  it('returns ok status with no integrations configured', () => {
    const result = createService({}).check();

    expect(result.status).toBe('ok');
    expect(result.integrations).toEqual({ github: false, sonarqube: false, anthropic: false });
    expect(() => new Date(result.timestamp).toISOString()).not.toThrow();
  });

  it('reports configured integrations without exposing secret values', () => {
    const result = createService({
      GITHUB_TOKEN: 'ghp_secret',
      SONARQUBE_URL: 'https://sonar.example.com',
      SONARQUBE_TOKEN: 'sq_secret',
      SONARQUBE_PROJECT_KEY: 'my-project',
      ANTHROPIC_API_KEY: 'sk-ant-secret',
    }).check();

    expect(result.integrations).toEqual({ github: true, sonarqube: true, anthropic: false });
    expect(JSON.stringify(result)).not.toMatch(/secret/);
  });
});
