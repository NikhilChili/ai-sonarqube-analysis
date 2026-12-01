/** Subset of the SonarQube Web API response shapes this app reads. */

export interface SonarIssuePayload {
  key: string;
  rule: string;
  severity?: string;
  type?: string;
  component: string;
  line?: number;
  textRange?: { startLine: number; endLine: number; startOffset?: number; endOffset?: number };
  message?: string;
  effort?: string;
  tags?: string[];
  impacts?: { softwareQuality: string; severity: string }[];
}

export interface SonarIssuesSearchPayload {
  total?: number;
  paging?: { pageIndex: number; pageSize: number; total: number };
  issues: SonarIssuePayload[];
  components?: { key: string; path?: string; qualifier?: string }[];
  rules?: { key: string; name: string }[];
}

export interface SonarProjectPullRequestsPayload {
  pullRequests: { key: string; branch?: string; base?: string; analysisDate?: string }[];
}

export interface SonarComponentShowPayload {
  component: { key: string; name?: string; path?: string };
}

export interface SonarProjectBranchesPayload {
  branches: { name: string; isMain: boolean; analysisDate?: string }[];
}
