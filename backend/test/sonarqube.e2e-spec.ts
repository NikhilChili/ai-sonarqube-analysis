import { signedIn } from './auth';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { SonarqubeService } from '../src/sonarqube/sonarqube.service';

describe('SonarQube (e2e)', () => {
  let app: INestApplication<App>;
  const getPullRequestIssues = jest.fn();

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SonarqubeService)
      .useValue({ getPullRequestIssues })
      .compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => getPullRequestIssues.mockReset());

  it('returns issues for a valid PR URL', async () => {
    getPullRequestIssues.mockResolvedValue({ issues: [] });
    await signedIn(app)
      .post('/api/sonarqube/pull-request-issues')
      .send({ url: 'https://github.com/org/web/pull/12' })
      .expect(200, { issues: [] });
    expect(getPullRequestIssues).toHaveBeenCalledWith({
      owner: 'org',
      repo: 'web',
      pullNumber: 12,
    });
  });

  it('rejects an invalid PR URL with 400', async () => {
    await signedIn(app)
      .post('/api/sonarqube/pull-request-issues')
      .send({ url: 'https://example.com/x' })
      .expect(400);
    expect(getPullRequestIssues).not.toHaveBeenCalled();
  });
});
