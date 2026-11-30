import { HttpException, Injectable, UnprocessableEntityException } from '@nestjs/common';
import type {
  CommentPlan,
  PostCommentResult,
  PostCommentsResponse,
  PreviewCommentsResponse,
  PullRequestRef,
  PullRequestResponse,
} from '@ai-sonar/shared';
import { AiService, type CachedAnalysis } from '../ai/ai.service';
import { GithubClient } from '../github/github.client';
import { GithubService } from '../github/github.service';
import { commentableLines } from '../sonarqube/diff-lines';
import { buildCommentBody, markerIssueKey } from './comment-format';

/** GitHub asks integrations to space out content-creating requests to avoid secondary rate limits. */
const WRITE_SPACING_MS = 1_000;

interface ExistingComment {
  id: number;
  kind: 'review' | 'issue';
  /** Anchor of an existing review comment (null when outdated or a general comment). */
  startLine: number | null;
  line: number | null;
}

interface PlannedComment extends CommentPlan {
  cached: CachedAnalysis;
  existing: ExistingComment | null;
}

type SuggestionDecision = { withSuggestion: boolean; note?: string };

interface GithubCommentPayload {
  id: number;
  body?: string | null;
  html_url: string;
  user?: { login: string } | null;
  line?: number | null;
  start_line?: number | null;
}

@Injectable()
export class CommentsService {
  private viewerLogin: Promise<string | null> | null = null;

  constructor(
    private readonly ai: AiService,
    private readonly github: GithubService,
    private readonly client: GithubClient,
  ) {}

  /** Overridable in tests. */
  protected sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /** What would be posted, without writing anything to GitHub. */
  async preview(
    ref: PullRequestRef,
    issueKeys: string[],
    suggestionIssueKeys: string[] = [],
  ): Promise<PreviewCommentsResponse> {
    const { pr, plans, missing } = await this.plan(ref, issueKeys, suggestionIssueKeys);
    return {
      pullRequest: {
        owner: ref.owner,
        repo: ref.repo,
        number: ref.pullNumber,
        headSha: pr.pullRequest.headSha,
      },
      plans: plans.map(
        ({ issueKey, placement, action, filePath, lineNumber, withSuggestion, note }) => ({
          issueKey,
          placement,
          action,
          filePath,
          lineNumber,
          withSuggestion,
          ...(note ? { note } : {}),
        }),
      ),
      missing,
    };
  }

  /**
   * Posts (or updates) one comment per analyzed issue. Never approves, requests changes on, or
   * merges the PR. Inline review comments fall back to a general PR comment when GitHub rejects
   * the line.
   */
  async post(
    ref: PullRequestRef,
    issueKeys: string[],
    suggestionIssueKeys: string[] = [],
  ): Promise<PostCommentsResponse> {
    const { pr, plans, missing } = await this.plan(ref, issueKeys, suggestionIssueKeys);
    const results: PostCommentResult[] = [];

    for (const [index, plan] of plans.entries()) {
      if (index > 0) await this.sleep(WRITE_SPACING_MS);
      results.push(await this.execute(ref, pr, plan));
    }
    return { results, missing };
  }

  private async execute(
    ref: PullRequestRef,
    pr: PullRequestResponse,
    plan: PlannedComment,
  ): Promise<PostCommentResult> {
    const base = `/repos/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}`;
    const { analysis } = plan.cached;
    const suggestion = plan.withSuggestion ? plan.cached.suggestion : undefined;
    const result = (
      status: PostCommentResult['status'],
      placement: PostCommentResult['placement'],
      htmlUrl: string | null,
      extra: Partial<PostCommentResult> = {},
    ): PostCommentResult => ({
      issueKey: plan.issueKey,
      status,
      placement,
      htmlUrl,
      withSuggestion: Boolean(suggestion) && placement === 'inline',
      ...(plan.note ? { note: plan.note } : {}),
      ...extra,
    });

    try {
      if (plan.existing) {
        const path =
          plan.existing.kind === 'review'
            ? `${base}/pulls/comments/${plan.existing.id}`
            : `${base}/issues/comments/${plan.existing.id}`;
        const updated = await this.client.patch<GithubCommentPayload>(path, {
          body: buildCommentBody(analysis, plan.placement, suggestion),
        });
        return result('updated', plan.placement, updated.html_url);
      }

      if (plan.placement === 'inline') {
        // A suggestion replaces exactly the commented lines, so the comment spans its range.
        const anchor = !suggestion
          ? { line: analysis.lineNumber }
          : suggestion.startLine === suggestion.endLine
            ? { line: suggestion.endLine }
            : { start_line: suggestion.startLine, start_side: 'RIGHT', line: suggestion.endLine };
        try {
          const created = await this.client.post<GithubCommentPayload>(
            `${base}/pulls/${ref.pullNumber}/comments`,
            {
              body: buildCommentBody(analysis, 'inline', suggestion),
              commit_id: pr.pullRequest.headSha,
              path: analysis.filePath,
              side: 'RIGHT',
              ...anchor,
            },
          );
          return result('created', 'inline', created.html_url);
        } catch (error) {
          // GitHub refuses lines outside the diff (or an outdated commit): post a general comment instead.
          if (!(error instanceof UnprocessableEntityException)) throw error;
        }
      }

      const created = await this.client.post<GithubCommentPayload>(
        `${base}/issues/${ref.pullNumber}/comments`,
        { body: buildCommentBody(analysis, 'general') },
      );
      return result(
        'created',
        'general',
        created.html_url,
        suggestion
          ? {
              note: 'GitHub rejected the inline comment, so it was posted as a general comment without the one-click fix.',
            }
          : {},
      );
    } catch (error) {
      return result('failed', plan.placement, null, {
        withSuggestion: false,
        error:
          error instanceof HttpException
            ? error.message
            : 'Unexpected error while posting the comment.',
      });
    }
  }

  private async plan(ref: PullRequestRef, issueKeys: string[], suggestionIssueKeys: string[]) {
    const wantsSuggestion = new Set(suggestionIssueKeys);
    const cached = issueKeys.map((key) => ({ key, cached: this.ai.getCachedAnalysis(ref, key) }));
    const missing = cached.filter((c) => !c.cached).map((c) => c.key);
    const available = cached.filter(
      (c): c is { key: string; cached: CachedAnalysis } => c.cached !== null,
    );

    const pr = await this.github.getPullRequest(ref);
    const existing = available.length
      ? await this.existingComments(ref)
      : new Map<string, ExistingComment>();
    const commentable = new Map<string, Set<number>>();
    for (const file of pr.files) {
      if (file.patch) commentable.set(file.filename, commentableLines(file.patch));
    }

    const plans: PlannedComment[] = available.map(({ key, cached: entry }) => {
      const { analysis } = entry;
      const previous = existing.get(key) ?? null;
      const onDiff =
        analysis.lineNumber !== null &&
        (commentable.get(analysis.filePath)?.has(analysis.lineNumber) ?? false);
      const placement: CommentPlan['placement'] = previous
        ? previous.kind === 'review'
          ? 'inline'
          : 'general'
        : onDiff
          ? 'inline'
          : 'general';
      const decision: SuggestionDecision = wantsSuggestion.has(key)
        ? suggestionDecision(entry, placement, previous, pr.pullRequest.headSha)
        : { withSuggestion: false };
      return {
        issueKey: key,
        placement,
        action: previous ? 'update' : 'create',
        filePath: analysis.filePath,
        lineNumber: analysis.lineNumber,
        ...decision,
        cached: entry,
        existing: previous,
      };
    });
    return { pr, plans, missing };
  }

  /** Comments previously posted by this app (same GitHub user, hidden marker), keyed by issue. */
  private async existingComments(ref: PullRequestRef): Promise<Map<string, ExistingComment>> {
    const base = `/repos/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}`;
    const [login, review, general] = await Promise.all([
      this.login(),
      this.client.getAll<GithubCommentPayload>(`${base}/pulls/${ref.pullNumber}/comments`),
      this.client.getAll<GithubCommentPayload>(`${base}/issues/${ref.pullNumber}/comments`),
    ]);

    const found = new Map<string, ExistingComment>();
    const collect = (comments: GithubCommentPayload[], kind: ExistingComment['kind']) => {
      for (const comment of comments) {
        const key = markerIssueKey(comment.body);
        // Only comments written with this token can be updated; ignore look-alikes from others.
        if (key && (!login || comment.user?.login === login) && !found.has(key)) {
          found.set(key, {
            id: comment.id,
            kind,
            line: comment.line ?? null,
            startLine: comment.start_line ?? null,
          });
        }
      }
    };
    collect(review, 'review');
    collect(general, 'issue');
    return found;
  }

  private login(): Promise<string | null> {
    this.viewerLogin ??= this.client
      .get<{ login: string }>('/user')
      .then((user) => user.login)
      .catch(() => {
        this.viewerLogin = null;
        return null;
      });
    return this.viewerLogin;
  }
}

/** Whether a requested Commit suggestion can be attached safely, and why not otherwise. */
function suggestionDecision(
  entry: CachedAnalysis,
  placement: CommentPlan['placement'],
  existing: ExistingComment | null,
  headSha: string,
): SuggestionDecision {
  const suggestion = entry.suggestion;
  if (!suggestion) return { withSuggestion: false, note: 'No one-click suggestion was prepared.' };
  if (suggestion.headSha !== headSha) {
    return {
      withSuggestion: false,
      note: 'The PR has new commits since the suggestion was prepared – prepare it again.',
    };
  }
  if (placement !== 'inline') {
    return { withSuggestion: false, note: 'Suggestions need an inline comment on the diff.' };
  }
  if (existing) {
    // An existing review comment cannot be moved; only attach if it already covers the same lines.
    const sameAnchor =
      existing.line === suggestion.endLine &&
      (existing.startLine ?? existing.line) === suggestion.startLine;
    if (!sameAnchor) {
      return {
        withSuggestion: false,
        note: 'The earlier comment for this issue is anchored to different lines, so the suggestion was not attached.',
      };
    }
  }
  return { withSuggestion: true };
}
