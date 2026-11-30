import { signedIn } from './auth';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { App } from 'supertest/types';
import type { PullRequestResponse } from '@ai-sonar/shared';
import { AppModule } from '../src/app.module';
import { GithubService } from '../src/github/github.service';

describe('GitHub (e2e)', () => {
  let app: INestApplication<App>;
  const getPullRequest = jest.fn();

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(GithubService)
      .useValue({ getPullRequest })
      .compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => getPullRequest.mockReset());

  it('returns PR details for a valid URL', async () => {
    const payload = { pullRequest: { number: 7 }, files: [], filesTruncated: false };
    getPullRequest.mockResolvedValue(payload);

    const response = await signedIn(app)
      .post('/api/github/pull-request')
      .send({ url: 'github.com/octo/app/pull/7/files' })
      .expect(200);

    expect(response.body as PullRequestResponse).toEqual(payload);
    expect(getPullRequest).toHaveBeenCalledWith({ owner: 'octo', repo: 'app', pullNumber: 7 });
  });

  it.each([
    [{}, /Missing "url".*Content-Type: application\/json/],
    [{ url: 42 }, /string/],
    [{ url: 'https://gitlab.com/a/b/pull/1' }, /github\.com/],
    [{ url: 'https://github.com/a/b/issues/1' }, /Pull Request/],
    [{ url: 'https://github.com/a/b/pull/1', extra: true }, /.+/],
  ])('rejects invalid body %j with 400', async (body, message) => {
    const response = await signedIn(app).post('/api/github/pull-request').send(body).expect(400);

    expect((response.body as { message: string }).message).toMatch(message);
    expect(getPullRequest).not.toHaveBeenCalled();
  });
});

describe('GitHub (e2e) – non-JSON body', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(GithubService)
      .useValue({ getPullRequest: jest.fn() })
      .compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('explains the expected JSON body when sent as text/plain', async () => {
    const response = await signedIn(app)
      .post('/api/github/pull-request')
      .set('Content-Type', 'text/plain')
      .send('https://github.com/octo/app/pull/7')
      .expect(400);

    expect((response.body as { message: string }).message).toMatch(
      /Content-Type: application\/json/,
    );
  });
});
