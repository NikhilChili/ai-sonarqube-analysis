import { inspectPullRequestSchema } from '@/server/github/github.schemas';
import { apiRoute } from '@/server/http/route';
import { services } from '@/server/services';

/** PR metadata and changed files (with diffs). Read-only – nothing is written to GitHub. */
export const POST = apiRoute({ body: inspectPullRequestSchema }, ({ body }) =>
  services().github.getPullRequest(body),
);
