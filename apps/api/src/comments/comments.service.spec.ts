import { UnprocessableEntityException } from '@nestjs/common';
import type { CommitSuggestion, PullRequestResponse, SonarIssue } from '@ai-sonar/shared';
import type { AiService, CachedAnalysis } from '../ai/ai.service';
import type { GithubClient } from '../github/github.client';
import type { GithubService } from '../github/github.service';
import { analysis } from '../../test/fixtures';
import { commentMarker } from './comment-format';
import { CommentsService } from './comments.service';

const ref = { owner: 'org', repo: 'web', pullNumber: 7 };

const pr = {
  pullRequest: { headSha: 'head-sha' },
  files: [
    { filename: 'src/app.ts', patch: '@@ -10,2 +10,3 @@\n ctx10\n+added11\n+added12\n ctx13' },
  ],
} as unknown as PullRequestResponse;

class TestCommentsService extends CommentsService {
  protected sleep(): Promise<void> {
    return Promise.resolve();
  }
}

type Comment = {
  id: number;
  body: string;
  user: { login: string };
  line?: number | null;
  start_line?: number | null;
};

interface SetupOptions {
  cached?: Record<string, CachedAnalysis>;
  existingReview?: Comment[];
  existingIssue?: Comment[];
  inlineFails?: boolean;
}

function setup({
  cached = {},
  existingReview = [],
  existingIssue = [],
  inlineFails = false,
}: SetupOptions = {}) {
  const ai = {
    getCachedAnalysis: jest.fn((_: unknown, key: string) => cached[key] ?? null),
  } as unknown as AiService;
  const github = { getPullRequest: jest.fn(() => Promise.resolve(pr)) } as unknown as GithubService;
  const get = jest.fn(() => Promise.resolve({ login: 'bot' }));
  const getAll = jest.fn((path: string) =>
    Promise.resolve(path.includes('/pulls/') ? existingReview : existingIssue),
  );
  const post = jest.fn((path: string) => {
    if (inlineFails && path.endsWith('/pulls/7/comments')) {
      return Promise.reject(new UnprocessableEntityException('line must be part of the diff'));
    }
    return Promise.resolve({ id: 1, html_url: `https://github.com/x${path}` });
  });
  const patch = jest.fn((path: string) =>
    Promise.resolve({ id: 2, html_url: `https://github.com/x${path}` }),
  );
  const client = { get, getAll, post, patch } as unknown as GithubClient;
  return { service: new TestCommentsService(ai, github, client), post, patch };
}

const entry = (overrides = {}, suggestion?: Partial<CommitSuggestion>) => ({
  analysis: analysis(overrides),
  issue: {} as SonarIssue,
  ...(suggestion
    ? {
        suggestion: {
          issueKey: 'AX-1',
          filePath: 'src/app.ts',
          startLine: 11,
          endLine: 12,
          originalLines: ['added11', 'added12'],
          replacement: 'fixed',
          headSha: 'head-sha',
          model: 'm',
          generatedAt: '',
          ...suggestion,
        },
      }
    : {}),
});

describe('CommentsService', () => {
  it('previews placement without writing to GitHub', async () => {
    const { service, post, patch } = setup({
      cached: {
        'AX-1': entry({ issueKey: 'AX-1', lineNumber: 11 }),
        'AX-2': entry({ issueKey: 'AX-2', lineNumber: 40 }),
      },
    });

    const result = await service.preview(ref, ['AX-1', 'AX-2', 'AX-404']);

    expect(result.plans.map((p) => [p.issueKey, p.placement, p.action])).toEqual([
      ['AX-1', 'inline', 'create'],
      ['AX-2', 'general', 'create'],
    ]);
    expect(result.missing).toEqual(['AX-404']);
    expect(post).not.toHaveBeenCalled();
    expect(patch).not.toHaveBeenCalled();
  });

  it('posts inline review comments on diff lines and general comments otherwise', async () => {
    const { service, post } = setup({
      cached: {
        'AX-1': entry({ issueKey: 'AX-1', lineNumber: 11 }),
        'AX-2': entry({ issueKey: 'AX-2', lineNumber: 40 }),
      },
    });

    const { results } = await service.post(ref, ['AX-1', 'AX-2']);

    expect(results.map((r) => [r.issueKey, r.status, r.placement])).toEqual([
      ['AX-1', 'created', 'inline'],
      ['AX-2', 'created', 'general'],
    ]);
    expect(post).toHaveBeenCalledWith(
      '/repos/org/web/pulls/7/comments',
      expect.objectContaining({
        commit_id: 'head-sha',
        path: 'src/app.ts',
        line: 11,
        side: 'RIGHT',
      }),
    );
    expect(post).toHaveBeenCalledWith(
      '/repos/org/web/issues/7/comments',
      expect.objectContaining({ body: expect.any(String) as string }),
    );
    // Never approves or merges.
    expect(post.mock.calls.some(([path]) => /reviews|merge/.test(path))).toBe(false);
  });

  it('falls back to a general comment when GitHub rejects the inline line', async () => {
    const { service } = setup({ cached: { 'AX-1': entry({ lineNumber: 11 }) }, inlineFails: true });
    const { results } = await service.post(ref, ['AX-1']);
    expect(results[0]).toMatchObject({ status: 'created', placement: 'general' });
  });

  it('updates the existing comment on rerun instead of posting a duplicate', async () => {
    const { service, post, patch } = setup({
      cached: { 'AX-1': entry({ lineNumber: 11 }) },
      existingReview: [{ id: 55, body: `${commentMarker('AX-1')}\nold`, user: { login: 'bot' } }],
    });

    const { results } = await service.post(ref, ['AX-1']);

    expect(results[0]).toMatchObject({ status: 'updated', placement: 'inline' });
    expect(patch).toHaveBeenCalledWith('/repos/org/web/pulls/comments/55', expect.anything());
    expect(post).not.toHaveBeenCalled();
  });

  it('ignores marker look-alikes written by other users', async () => {
    const { service, post } = setup({
      cached: { 'AX-1': entry({ lineNumber: 40 }) },
      existingIssue: [
        { id: 9, body: `${commentMarker('AX-1')}\nfake`, user: { login: 'someone-else' } },
      ],
    });
    const { results } = await service.post(ref, ['AX-1']);
    expect(results[0]).toMatchObject({ status: 'created', placement: 'general' });
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('reports failures per issue without stopping the others', async () => {
    const { service, post } = setup({
      cached: {
        'AX-1': entry({ issueKey: 'AX-1', lineNumber: 40 }),
        'AX-2': entry({ issueKey: 'AX-2', lineNumber: 40 }),
      },
    });
    post.mockRejectedValueOnce(new UnprocessableEntityException('nope'));
    const { results } = await service.post(ref, ['AX-1', 'AX-2']);
    expect(results.map((r) => r.status)).toEqual(['failed', 'created']);
  });

  describe('one-click Commit suggestions (opt-in)', () => {
    it('posts a multi-line inline comment with a suggestion block only when requested', async () => {
      const { service, post } = setup({ cached: { 'AX-1': entry({ lineNumber: 11 }, {}) } });

      const { results } = await service.post(ref, ['AX-1'], ['AX-1']);

      expect(results[0]).toMatchObject({
        status: 'created',
        placement: 'inline',
        withSuggestion: true,
      });
      const [, body] = post.mock.calls[0] as unknown as [string, Record<string, unknown>];
      expect(body).toMatchObject({ start_line: 11, start_side: 'RIGHT', line: 12, side: 'RIGHT' });
      expect(body.body).toContain('```suggestion\nfixed\n```');
    });

    it('does not attach a prepared suggestion unless it was requested', async () => {
      const { service, post } = setup({ cached: { 'AX-1': entry({ lineNumber: 11 }, {}) } });
      const { results } = await service.post(ref, ['AX-1']);
      expect(results[0].withSuggestion).toBe(false);
      const [, body] = post.mock.calls[0] as unknown as [string, Record<string, unknown>];
      expect(body.body).not.toContain('```suggestion');
      expect(body).not.toHaveProperty('start_line');
    });

    it('skips a stale suggestion when the PR has new commits', async () => {
      const { service } = setup({
        cached: { 'AX-1': entry({ lineNumber: 11 }, { headSha: 'old-sha' }) },
      });
      const preview = await service.preview(ref, ['AX-1'], ['AX-1']);
      expect(preview.plans[0]).toMatchObject({
        withSuggestion: false,
        note: expect.stringMatching(/new commits/) as string,
      });
    });

    it('only adds a suggestion to an existing comment anchored to the same lines', async () => {
      const same = setup({
        cached: { 'AX-1': entry({ lineNumber: 11 }, {}) },
        existingReview: [
          { id: 5, body: commentMarker('AX-1'), user: { login: 'bot' }, start_line: 11, line: 12 },
        ],
      });
      expect((await same.service.preview(ref, ['AX-1'], ['AX-1'])).plans[0]).toMatchObject({
        action: 'update',
        withSuggestion: true,
      });

      const other = setup({
        cached: { 'AX-1': entry({ lineNumber: 11 }, {}) },
        existingReview: [
          {
            id: 5,
            body: commentMarker('AX-1'),
            user: { login: 'bot' },
            start_line: null,
            line: 11,
          },
        ],
      });
      expect((await other.service.preview(ref, ['AX-1'], ['AX-1'])).plans[0]).toMatchObject({
        action: 'update',
        withSuggestion: false,
        note: expect.stringMatching(/anchored to different lines/) as string,
      });
    });
  });
});
