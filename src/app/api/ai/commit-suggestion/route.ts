import { analyzeIssueSchema } from '@/server/ai/ai.schemas';
import { apiRoute } from '@/server/http/route';
import { services } from '@/server/services';

/** Optional: exact line replacement for a one-click GitHub "Commit suggestion". */
export const POST = apiRoute({ body: analyzeIssueSchema }, ({ body }) =>
  services().ai.prepareCommitSuggestion(body.ref, body.issueKey),
);
