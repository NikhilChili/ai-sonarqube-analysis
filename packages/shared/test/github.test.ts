import { parsePullRequestUrl } from '../src/github';

describe('parsePullRequestUrl', () => {
  it.each([
    ['https://github.com/octocat/hello-world/pull/42', 'octocat', 'hello-world', 42],
    ['  https://www.github.com/Org-1/repo.name_x/pull/7/files  ', 'Org-1', 'repo.name_x', 7],
    ['https://github.com/a/b/pull/1?diff=split#discussion_r1', 'a', 'b', 1],
    ['http://github.com/a/b/pull/99/commits/abc123', 'a', 'b', 99],
    ['github.com/a/b/pull/5', 'a', 'b', 5],
    ['www.github.com/a/b/pull/6/files', 'a', 'b', 6],
  ])('parses %s', (url, owner, repo, pullNumber) => {
    expect(parsePullRequestUrl(url)).toEqual({ ok: true, value: { owner, repo, pullNumber } });
  });

  it.each([
    ['', /Enter a GitHub/],
    ['not a url', /github\.com|valid URL/],
    ['javascript:alert(1)', /https/],
    ['ftp://github.com/a/b/pull/1', /https/],
    ['https://user:pass@github.com/a/b/pull/1', /credentials/],
    ['https://gitlab.com/a/b/pull/1', /github\.com/],
    ['https://github.com.evil.com/a/b/pull/1', /github\.com/],
    ['https://github.com:8443/a/b/pull/1', /github\.com/],
    ['https://github.com/a/b/issues/1', /Pull Request/],
    ['https://github.com/a/b', /Pull Request/],
    ['https://github.com/-bad/b/pull/1', /owner/],
    ['https://github.com/a/../pull/1', /Pull Request|repository/],
    ['https://github.com/a/b%2Fc/pull/1', /repository name/],
    ['https://github.com/a/b/pull/0', /number/],
    ['https://github.com/a/b/pull/12abc', /number/],
    ['https://github.com/a/b/pull/99999999999', /number/],
    [`https://github.com/a/b/pull/1?${'x'.repeat(2100)}`, /too long/],
  ])('rejects %s', (url, message) => {
    const result = parsePullRequestUrl(url);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(message);
  });
});
