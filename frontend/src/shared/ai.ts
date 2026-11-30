import type { SonarIssueType, SonarSeverity } from './sonar';

export const AI_CONFIDENCE_LEVELS = ['high', 'medium', 'low'] as const;
export type AiConfidence = (typeof AI_CONFIDENCE_LEVELS)[number];

/** Body of `POST /api/ai/analyze-issue`. */
export interface AnalyzeIssueRequest {
  url: string;
  issueKey: string;
}

/**
 * Claude's analysis of one SonarQube issue. Issue identity (key, rule, file, line…) comes from
 * SonarQube, never from the model; the text fields are validated model output.
 */
export interface IssueAnalysis {
  issueKey: string;
  rule: string;
  ruleName: string | null;
  severity: SonarSeverity;
  type: SonarIssueType;
  message: string;
  filePath: string;
  lineNumber: number | null;
  endLine: number | null;
  sonarUrl: string;
  /** Why the issue exists in this code. */
  explanation: string;
  /** Potential impact on the code. */
  impact: string;
  /** Corrected code snippet (may be empty when the context is insufficient). */
  suggestedFix: string;
  /** Why the suggested fix is better. */
  fixExplanation: string;
  /** Possible behavior changes or risks. */
  risk: string;
  confidence: AiConfidence;
  /** Language hint for rendering the fix, e.g. "typescript". */
  language: string | null;
  /** Model that produced the analysis (may differ from the configured one after a fallback). */
  model: string;
  generatedAt: string;
  /** Number of secret-like values redacted from the code before it was sent to Claude. */
  redactions: number;
}

/** Body of `POST /api/ai/commit-suggestion`. */
export interface CommitSuggestionRequest {
  url: string;
  issueKey: string;
}

/**
 * An exact replacement for lines `startLine`–`endLine` of the PR head version of a file, posted as
 * a GitHub "suggested change" that reviewers can apply with "Commit suggestion". Optional; only
 * created when the user asks for it.
 */
export interface CommitSuggestion {
  issueKey: string;
  filePath: string;
  startLine: number;
  endLine: number;
  /** The current lines at the PR head commit. */
  originalLines: string[];
  /** Replacement text for exactly those lines (empty string deletes them). */
  replacement: string;
  /** PR head commit the suggestion was prepared against. */
  headSha: string;
  model: string;
  generatedAt: string;
}

/** Body of `POST /api/github/comments` and `POST /api/github/comments/preview`. */
export interface PostCommentsRequest {
  url: string;
  issueKeys: string[];
  /** Subset of `issueKeys` whose comment should include the prepared Commit suggestion. */
  suggestionIssueKeys?: string[];
}

export type CommentPlacement = 'inline' | 'general';

export interface CommentPlan {
  issueKey: string;
  /** Inline review comment on the diff line, or a general PR comment. */
  placement: CommentPlacement;
  /** `update` when a comment for this issue was already posted by this app. */
  action: 'create' | 'update';
  filePath: string;
  lineNumber: number | null;
  /** True when the comment will carry a one-click Commit suggestion. */
  withSuggestion: boolean;
  /** Why a requested suggestion will not be attached, if applicable. */
  note?: string;
}

export interface PreviewCommentsResponse {
  pullRequest: { owner: string; repo: string; number: number; headSha: string };
  plans: CommentPlan[];
  /** Issue keys without a current analysis (analyze them first). */
  missing: string[];
}

export interface PostCommentResult {
  issueKey: string;
  status: 'created' | 'updated' | 'failed';
  placement: CommentPlacement;
  htmlUrl: string | null;
  withSuggestion: boolean;
  error?: string;
  note?: string;
}

export interface PostCommentsResponse {
  results: PostCommentResult[];
  missing: string[];
}
