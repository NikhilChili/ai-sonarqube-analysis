import { MAX_PR_URL_LENGTH, parsePullRequestUrl } from '@ai-sonar/shared';
import { z } from 'zod';

const BODY_HINT =
  'Send a JSON body like {"url": "https://github.com/owner/repo/pull/123"} with the header Content-Type: application/json.';

/** Body of `POST /api/github/pull-request`, transformed into a validated PullRequestRef. */
export const inspectPullRequestSchema = z
  .object(
    {
      url: z
        .string({
          error: (issue) =>
            issue.input === undefined ? `Missing "url". ${BODY_HINT}` : '"url" must be a string.',
        })
        .max(MAX_PR_URL_LENGTH, 'The URL is too long.'),
    },
    { error: `Invalid request body. ${BODY_HINT}` },
  )
  .strict()
  .transform((body, ctx) => {
    const result = parsePullRequestUrl(body.url);
    if (!result.ok) {
      ctx.addIssue({ code: 'custom', message: result.error, path: ['url'] });
      return z.NEVER;
    }
    return result.value;
  });
