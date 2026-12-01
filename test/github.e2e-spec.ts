import { signedIn } from './auth';
import type { PullRequestResponse } from '@/shared';
import type { GithubService } from '@/server/github/github.service';
import { setServicesForTesting } from '@/server/services';

describe('GitHub (e2e)', () => {
  const getPullRequest = jest.fn();

  beforeAll(() =>
    setServicesForTesting({ github: { getPullRequest } as unknown as GithubService }),
  );
  afterAll(() => setServicesForTesting());

  beforeEach(() => getPullRequest.mockReset());

  it('returns PR details for a valid URL', async () => {
    const payload = { pullRequest: { number: 7 }, files: [], filesTruncated: false };
    getPullRequest.mockResolvedValue(payload);

    const response = await signedIn()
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
    const response = await signedIn().post('/api/github/pull-request').send(body).expect(400);

    expect((response.body as { message: string }).message).toMatch(message);
    expect(getPullRequest).not.toHaveBeenCalled();
  });
});

describe('GitHub (e2e) – non-JSON body', () => {
  beforeAll(() =>
    setServicesForTesting({ github: { getPullRequest: jest.fn() } as unknown as GithubService }),
  );
  afterAll(() => setServicesForTesting());

  it('explains the expected JSON body when sent as text/plain', async () => {
    const response = await signedIn()
      .post('/api/github/pull-request')
      .set('Content-Type', 'text/plain')
      .send('https://github.com/octo/app/pull/7')
      .expect(400);

    expect((response.body as { message: string }).message).toMatch(
      /Content-Type: application\/json/,
    );
  });
});
