import { inspectPullRequestSchema } from '@/server/github/github.schemas';
import { apiRoute } from '@/server/http/route';
import { services } from '@/server/services';

/** SonarQube issues related to a Pull Request. Read-only. */
export const POST = apiRoute({ body: inspectPullRequestSchema }, ({ body }) =>
  services().sonarqube.getPullRequestIssues(body),
);
