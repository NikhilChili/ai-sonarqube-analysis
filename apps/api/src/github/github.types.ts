/** Subset of the GitHub REST API response shapes this app reads. */

export interface GithubPullRequestPayload {
  number: number;
  title: string;
  state: 'open' | 'closed';
  draft?: boolean;
  merged?: boolean;
  merged_at: string | null;
  html_url: string;
  user: { login: string } | null;
  base: { ref: string; sha: string };
  head: { ref: string; sha: string };
  created_at: string;
  updated_at: string;
  commits: number;
  additions: number;
  deletions: number;
  changed_files: number;
}

export interface GithubPullRequestFilePayload {
  filename: string;
  previous_filename?: string;
  status: string;
  additions: number;
  deletions: number;
  changes: number;
  patch?: string;
}
