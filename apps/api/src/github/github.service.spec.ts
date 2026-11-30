import { requestContext } from '../auth/request-context';
import type { GithubClient } from './github.client';
import { GithubService, MAX_FILES, MAX_PATCH_CHARS } from './github.service';
import type { GithubPullRequestFilePayload, GithubPullRequestPayload } from './github.types';

const ref = { owner: 'octo', repo: 'app', pullNumber: 7 };

function pullRequest(overrides: Partial<GithubPullRequestPayload> = {}): GithubPullRequestPayload {
  return {
    number: 7,
    title: 'Add feature',
    state: 'open',
    draft: false,
    merged: false,
    merged_at: null,
    html_url: 'https://github.com/octo/app/pull/7',
    user: { login: 'dev' },
    base: { ref: 'main', sha: 'base-sha' },
    head: { ref: 'feature', sha: 'head-sha' },
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-02T00:00:00Z',
    commits: 2,
    additions: 10,
    deletions: 3,
    changed_files: 1,
    ...overrides,
  };
}

function file(index: number, overrides: Partial<GithubPullRequestFilePayload> = {}) {
  return {
    filename: `src/file-${index}.ts`,
    status: 'modified',
    additions: 1,
    deletions: 1,
    changes: 2,
    patch: '@@ -1 +1 @@\n-a\n+b',
    ...overrides,
  };
}

function createService(prPayload: GithubPullRequestPayload, files: GithubPullRequestFilePayload[]) {
  const get = jest.fn((path: string, params?: Record<string, string | number>) => {
    if (path.endsWith('/files')) {
      const page = Number(params?.page ?? 1);
      return Promise.resolve(files.slice((page - 1) * 100, page * 100));
    }
    return Promise.resolve(prPayload);
  });
  return { service: new GithubService({ get } as unknown as GithubClient), get };
}

describe('GithubService', () => {
  it('maps PR metadata and changed files', async () => {
    const { service, get } = createService(pullRequest(), [
      file(1, { status: 'renamed', previous_filename: 'src/old.ts' }),
    ]);

    const result = await service.getPullRequest(ref);

    expect(get).toHaveBeenCalledWith('/repos/octo/app/pulls/7');
    expect(result.pullRequest).toMatchObject({
      owner: 'octo',
      repo: 'app',
      number: 7,
      state: 'open',
      author: 'dev',
      baseRef: 'main',
      headRef: 'feature',
      headSha: 'head-sha',
    });
    expect(result.files).toEqual([
      {
        filename: 'src/file-1.ts',
        previousFilename: 'src/old.ts',
        status: 'renamed',
        additions: 1,
        deletions: 1,
        changes: 2,
        patch: '@@ -1 +1 @@\n-a\n+b',
        patchTruncated: false,
      },
    ]);
    expect(result.filesTruncated).toBe(false);
  });

  it('reports merged PRs as merged', async () => {
    const { service } = createService(
      pullRequest({ state: 'closed', merged_at: '2026-01-03T00:00:00Z' }),
      [],
    );
    expect((await service.getPullRequest(ref)).pullRequest.state).toBe('merged');
  });

  it('paginates files and caps them at MAX_FILES', async () => {
    const files = Array.from({ length: 450 }, (_, i) => file(i));
    const { service, get } = createService(pullRequest({ changed_files: 450 }), files);

    const result = await service.getPullRequest(ref);

    expect(result.files).toHaveLength(MAX_FILES);
    expect(result.filesTruncated).toBe(true);
    expect(get.mock.calls.filter(([path]) => path.endsWith('/files'))).toHaveLength(3);
  });

  it('truncates very large patches and keeps missing patches as null', async () => {
    const { service } = createService(pullRequest({ changed_files: 2 }), [
      file(1, { patch: 'x'.repeat(MAX_PATCH_CHARS + 50) }),
      file(2, { patch: undefined, status: 'something-new' }),
    ]);

    const [large, binary] = (await service.getPullRequest(ref)).files;

    expect(large.patch).toHaveLength(MAX_PATCH_CHARS);
    expect(large.patchTruncated).toBe(true);
    expect(binary.patch).toBeNull();
    expect(binary.status).toBe('changed');
  });

  it('caches results briefly and does not cache failures', async () => {
    const { service, get } = createService(pullRequest(), [file(1)]);

    await service.getPullRequest(ref);
    await service.getPullRequest({ ...ref, owner: 'OCTO' });
    expect(get).toHaveBeenCalledTimes(2); // PR + 1 files page, fetched once

    get.mockRejectedValueOnce(new Error('boom'));
    const other = { ...ref, pullNumber: 8 };
    await expect(service.getPullRequest(other)).rejects.toThrow('boom');
    await expect(service.getPullRequest(other)).resolves.toBeDefined();
  });

  it('never serves a PR cached for another user or another token', async () => {
    const { service, get } = createService(pullRequest(), [file(1)]);
    const as = (login: string, token: string) =>
      requestContext.run(
        {
          session: { login, name: null, email: null, avatarUrl: null, exp: 0 },
          providedGithubToken: token,
          githubToken: token,
        },
        () => service.getPullRequest(ref),
      );

    await as('alice', 'token-a');
    await as('alice', 'token-a');
    expect(get).toHaveBeenCalledTimes(2); // cached for alice + her token

    // bob must fetch with his own token: GitHub decides whether he may read the repository.
    get.mockRejectedValueOnce(new Error('404 for bob'));
    await expect(as('bob', 'token-b')).rejects.toThrow('404 for bob');

    // A replaced token (possibly with less access) does not reuse the old token's result.
    get.mockRejectedValueOnce(new Error('403 for new token'));
    await expect(as('alice', 'token-a2')).rejects.toThrow('403 for new token');
  });
});
