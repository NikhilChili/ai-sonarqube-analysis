import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { HealthResponse } from '@ai-sonar/shared';
import type { Env } from '../config/env.validation';

@Injectable()
export class HealthService {
  constructor(private readonly config: ConfigService<Env, true>) {}

  check(): HealthResponse {
    const has = (key: keyof Env) => Boolean(this.config.get(key, { infer: true }));

    return {
      status: 'ok',
      service: 'ai-sonarqube-issue-fixer-api',
      uptime: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
      // Report only whether credentials are present – never their values.
      integrations: {
        github: has('GITHUB_TOKEN'),
        sonarqube:
          has('SONARQUBE_URL') &&
          has('SONARQUBE_TOKEN') &&
          (has('SONARQUBE_PROJECT_KEY') || has('SONARQUBE_PROJECT_MAP')),
        anthropic: has('ANTHROPIC_API_KEY') && has('ANTHROPIC_MODEL'),
      },
    };
  }
}
