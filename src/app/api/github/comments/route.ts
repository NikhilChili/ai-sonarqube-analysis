import { postCommentsSchema } from '@/server/ai/ai.schemas';
import { apiRoute } from '@/server/http/route';
import { services } from '@/server/services';

/** Publishes the reviewed analyses as PR comments. Never approves or merges the PR. */
export const POST = apiRoute({ body: postCommentsSchema }, ({ body }) =>
  services().comments.post(body.ref, body.issueKeys, body.suggestionIssueKeys),
);
