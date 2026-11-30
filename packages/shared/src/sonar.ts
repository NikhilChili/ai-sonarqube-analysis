/** SonarQube issue severities, ordered from most to least severe. */
export const SONAR_SEVERITIES = ['BLOCKER', 'CRITICAL', 'MAJOR', 'MINOR', 'INFO'] as const;
export type SonarSeverity = (typeof SONAR_SEVERITIES)[number];

/** SonarQube issue types this app supports. */
export const SONAR_ISSUE_TYPES = ['BUG', 'VULNERABILITY', 'CODE_SMELL'] as const;
export type SonarIssueType = (typeof SONAR_ISSUE_TYPES)[number];

/** Software qualities affected by an issue (SonarQube "Clean Code" taxonomy). */
export const SONAR_SOFTWARE_QUALITIES = ['MAINTAINABILITY', 'RELIABILITY', 'SECURITY'] as const;
export type SonarSoftwareQuality = (typeof SONAR_SOFTWARE_QUALITIES)[number];

/**
 * How an issue relates to the Pull Request:
 * - `pull-request`  – reported by SonarQube's analysis of this PR (introduced by the PR)
 * - `changed-lines` – existing issue on lines the PR adds or removes (when PR analysis is unavailable)
 *
 * Issues elsewhere in the changed files are intentionally not returned.
 */
export const ISSUE_SCOPES = ['pull-request', 'changed-lines'] as const;
export type IssueScope = (typeof ISSUE_SCOPES)[number];

/** A window of the analyzed source around an issue. `lines[0]` is line `startLine`. */
export interface CodeContext {
  startLine: number;
  lines: string[];
}

export interface SonarIssue {
  key: string;
  rule: string;
  ruleName: string | null;
  severity: SonarSeverity;
  type: SonarIssueType;
  softwareQualities: SonarSoftwareQuality[];
  message: string;
  /** Path of the file in the repository (as in the PR when matched). */
  filePath: string;
  /** First and last line of the issue; `null` for file-level issues. */
  line: number | null;
  endLine: number | null;
  scope: IssueScope;
  effort: string | null;
  tags: string[];
  codeContext: CodeContext | null;
  /** Link to the issue in the SonarQube UI. */
  sonarUrl: string;
}

/** `pull-request`: SonarQube analyzed this PR. `branch`: matched from the main branch analysis. */
export type SonarAnalysisMode = 'pull-request' | 'branch';

/** Response body of `POST /api/sonarqube/pull-request-issues`. */
export interface PullRequestIssuesResponse {
  projectKey: string;
  /** Display name of the SonarQube project, e.g. "Customer Web UAT". */
  projectName: string | null;
  mode: SonarAnalysisMode;
  /** Branch whose analysis was used (branch mode). */
  analyzedBranch: string | null;
  analysisDate: string | null;
  /** All open issues in the SonarQube project (or PR analysis), for context. */
  projectIssueTotal: number;
  issues: SonarIssue[];
  /** True when not all project issues could be fetched or returned. */
  truncated: boolean;
  /** Human-readable notes about how the results were obtained and their limitations. */
  notes: string[];
}
