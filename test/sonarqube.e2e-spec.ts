import { signedIn } from './auth';
import type { SonarqubeService } from '@/server/sonarqube/sonarqube.service';
import { setServicesForTesting } from '@/server/services';

describe('SonarQube (e2e)', () => {
  const getPullRequestIssues = jest.fn();

  beforeAll(() =>
    setServicesForTesting({ sonarqube: { getPullRequestIssues } as unknown as SonarqubeService }),
  );
  afterAll(() => setServicesForTesting());

  beforeEach(() => getPullRequestIssues.mockReset());

  it('returns issues for a valid PR URL', async () => {
    getPullRequestIssues.mockResolvedValue({ issues: [] });
    await signedIn()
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
    await signedIn()
      .post('/api/sonarqube/pull-request-issues')
      .send({ url: 'https://example.com/x' })
      .expect(400);
    expect(getPullRequestIssues).not.toHaveBeenCalled();
  });
});
