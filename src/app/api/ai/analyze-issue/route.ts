import { analyzeIssueSchema } from '@/server/ai/ai.schemas';
import { apiRoute } from '@/server/http/route';
import { services } from '@/server/services';

/** Claude explanation and fix suggestion for one SonarQube issue of the PR. */
export const POST = apiRoute({ body: analyzeIssueSchema }, ({ body }) =>
  services().ai.analyzeIssue(body.ref, body.issueKey),
);
