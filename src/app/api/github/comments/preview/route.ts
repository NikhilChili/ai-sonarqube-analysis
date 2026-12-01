import { postCommentsSchema } from '@/server/ai/ai.schemas';
import { apiRoute } from '@/server/http/route';
import { services } from '@/server/services';

/** Read-only: where each analysis would be posted (inline/general, create/update). */
export const POST = apiRoute({ body: postCommentsSchema }, ({ body }) =>
  services().comments.preview(body.ref, body.issueKeys, body.suggestionIssueKeys),
);
