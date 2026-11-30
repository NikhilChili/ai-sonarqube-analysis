import { z } from 'zod';
import { inspectPullRequestSchema } from '../github/github.schemas';

const issueKey = z
  .string({ error: '"issueKey" must be a string.' })
  .regex(/^[A-Za-z0-9_.:-]{1,100}$/, 'Invalid issue key.');

/** Body of `POST /api/ai/analyze-issue`. */
export const analyzeIssueSchema = z
  .object({ url: z.string(), issueKey })
  .strict()
  .transform((body, ctx) => {
    const ref = inspectPullRequestSchema.safeParse({ url: body.url });
    if (!ref.success) {
      ref.error.issues.forEach((issue) => ctx.addIssue({ code: 'custom', message: issue.message }));
      return z.NEVER;
    }
    return { ref: ref.data, issueKey: body.issueKey };
  });

/** Body of `POST /api/github/comments[/preview]`. */
export const postCommentsSchema = z
  .object({
    url: z.string(),
    issueKeys: z.array(issueKey).min(1, 'Select at least one issue.').max(100, 'Too many issues.'),
    suggestionIssueKeys: z.array(issueKey).max(100).optional(),
  })
  .strict()
  .transform((body, ctx) => {
    const ref = inspectPullRequestSchema.safeParse({ url: body.url });
    if (!ref.success) {
      ref.error.issues.forEach((issue) => ctx.addIssue({ code: 'custom', message: issue.message }));
      return z.NEVER;
    }
    const issueKeys = [...new Set(body.issueKeys)];
    // Suggestions are only attached to issues that are being posted.
    const suggestionIssueKeys = (body.suggestionIssueKeys ?? []).filter((key) =>
      issueKeys.includes(key),
    );
    return { ref: ref.data, issueKeys, suggestionIssueKeys: [...new Set(suggestionIssueKeys)] };
  });
