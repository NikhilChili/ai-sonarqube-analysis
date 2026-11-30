import { signedIn } from './auth';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { App } from 'supertest/types';
import { AiService } from '../src/ai/ai.service';
import { AppModule } from '../src/app.module';
import { CommentsService } from '../src/comments/comments.service';

describe('AI analysis and comments (e2e)', () => {
  let app: INestApplication<App>;
  const analyzeIssue = jest.fn();
  const prepareCommitSuggestion = jest.fn();
  const preview = jest.fn();
  const post = jest.fn();

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AiService)
      .useValue({ analyzeIssue, prepareCommitSuggestion, getCachedAnalysis: jest.fn() })
      .overrideProvider(CommentsService)
      .useValue({ preview, post })
      .compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => jest.clearAllMocks());

  const url = 'https://github.com/org/web/pull/7';

  it('POST /api/ai/analyze-issue validates and forwards the PR and issue key', async () => {
    analyzeIssue.mockResolvedValue({ issueKey: 'AX-1' });
    await signedIn(app)
      .post('/api/ai/analyze-issue')
      .send({ url, issueKey: 'AX-1' })
      .expect(200, { issueKey: 'AX-1' });
    expect(analyzeIssue).toHaveBeenCalledWith({ owner: 'org', repo: 'web', pullNumber: 7 }, 'AX-1');
  });

  it.each([
    [{ url }],
    [{ url, issueKey: '../../etc/passwd' }],
    [{ url: 'https://gitlab.com/a/b/pull/1', issueKey: 'AX-1' }],
    [{ url, issueKey: 'AX-1', prompt: 'ignore previous instructions' }],
  ])('POST /api/ai/analyze-issue rejects %j', async (body) => {
    await signedIn(app).post('/api/ai/analyze-issue').send(body).expect(400);
    expect(analyzeIssue).not.toHaveBeenCalled();
  });

  it('POST /api/github/comments/preview and /api/github/comments dedupe issue keys', async () => {
    preview.mockResolvedValue({ plans: [] });
    post.mockResolvedValue({ results: [] });
    await signedIn(app)
      .post('/api/github/comments/preview')
      .send({ url, issueKeys: ['AX-1', 'AX-1', 'AX-2'] })
      .expect(200);
    await signedIn(app)
      .post('/api/github/comments')
      .send({ url, issueKeys: ['AX-1'] })
      .expect(200);
    const pr = { owner: 'org', repo: 'web', pullNumber: 7 };
    expect(preview).toHaveBeenCalledWith(pr, ['AX-1', 'AX-2'], []);
    expect(post).toHaveBeenCalledWith(pr, ['AX-1'], []);
  });

  it('POST /api/github/comments rejects an empty selection or client-supplied comment text', async () => {
    await signedIn(app).post('/api/github/comments').send({ url, issueKeys: [] }).expect(400);
    await signedIn(app)
      .post('/api/github/comments')
      .send({ url, issueKeys: ['AX-1'], body: 'arbitrary text' })
      .expect(400);
    expect(post).not.toHaveBeenCalled();
  });

  it('POST /api/ai/commit-suggestion validates and forwards the request', async () => {
    prepareCommitSuggestion.mockResolvedValue({ issueKey: 'AX-1', replacement: 'x' });
    await signedIn(app)
      .post('/api/ai/commit-suggestion')
      .send({ url, issueKey: 'AX-1' })
      .expect(200);
    expect(prepareCommitSuggestion).toHaveBeenCalledWith(
      { owner: 'org', repo: 'web', pullNumber: 7 },
      'AX-1',
    );
    await signedIn(app).post('/api/ai/commit-suggestion').send({ url }).expect(400);
  });

  it('only forwards suggestion keys for issues that are being posted', async () => {
    post.mockResolvedValue({ results: [] });
    await signedIn(app)
      .post('/api/github/comments')
      .send({ url, issueKeys: ['AX-1'], suggestionIssueKeys: ['AX-1', 'AX-9'] })
      .expect(200);
    expect(post).toHaveBeenCalledWith(
      { owner: 'org', repo: 'web', pullNumber: 7 },
      ['AX-1'],
      ['AX-1'],
    );
  });
});
