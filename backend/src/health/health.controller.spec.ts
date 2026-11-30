import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';

describe('HealthController', () => {
  async function createController(env: Record<string, string | undefined>) {
    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        HealthService,
        // Stub instead of a real ConfigService so the developer's shell env can't leak in.
        { provide: ConfigService, useValue: { get: (key: string) => env[key] } },
      ],
    }).compile();
    return moduleRef.get(HealthController);
  }

  it('returns ok status with no integrations configured', async () => {
    const controller = await createController({});
    const result = controller.check();

    expect(result.status).toBe('ok');
    expect(result.integrations).toEqual({ github: false, sonarqube: false, anthropic: false });
    expect(() => new Date(result.timestamp).toISOString()).not.toThrow();
  });

  it('reports configured integrations without exposing secret values', async () => {
    const controller = await createController({
      GITHUB_TOKEN: 'ghp_secret',
      SONARQUBE_URL: 'https://sonar.example.com',
      SONARQUBE_TOKEN: 'sq_secret',
      SONARQUBE_PROJECT_KEY: 'my-project',
      ANTHROPIC_API_KEY: 'sk-ant-secret',
    });
    const result = controller.check();

    expect(result.integrations).toEqual({ github: true, sonarqube: true, anthropic: false });
    expect(JSON.stringify(result)).not.toMatch(/secret/);
  });
});
