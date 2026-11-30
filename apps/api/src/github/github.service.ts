import { Injectable } from '@nestjs/common';
import type {
  ChangedFile,
  ChangedFileStatus,
  PullRequestDetails,
  PullRequestRef,
  PullRequestResponse,
} from '@ai-sonar/shared';
import { userCacheScope } from '../auth/request-context';
import { GithubClient } from './github.client';
import type { GithubPullRequestFilePayload, GithubPullRequestPayload } from './github.types';

const FILES_PER_PAGE = 100;
/** Short-lived in-memory cache so loading a PR and then its SonarQube issues hits GitHub once. */
const CACHE_TTL_MS = 60_000;
const CACHE_MAX_ENTRIES = 50;
/** Upper bound on files fetched per PR, to limit API calls and payload size. */
export const MAX_FILES = 300;
/** Upper bound on characters kept per file patch. */
export const MAX_PATCH_CHARS = 20_000;

const FILE_STATUSES = new Set<ChangedFileStatus>([
  'added',
  'removed',
  'modified',
  'renamed',
  'copied',
  'changed',
  'unchanged',
]);

@Injectable()
export class GithubService {
  private readonly cache = new Map<
    string,
    { expiresAt: number; value: Promise<PullRequestResponse> }
  >();

  constructor(private readonly client: GithubClient) {}

  /** Returns PR details, reusing a result fetched within the last minute. */
  getPullRequest(ref: PullRequestRef): Promise<PullRequestResponse> {
    // Per user: a cached PR must not reach someone whose token cannot read the repository.
    const key = userCacheScope() + `${ref.owner}/${ref.repo}#${ref.pullNumber}`.toLowerCase();
    const cached = this.cache.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.value;

    const value = this.fetchPullRequest(ref);
    this.cache.delete(key);
    this.cache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, value });
    // Never cache failures; Map preserves insertion order, so the first key is the oldest.
    value.catch(() => this.cache.delete(key));
    if (this.cache.size > CACHE_MAX_ENTRIES) this.cache.delete(this.cache.keys().next().value!);
    return value;
  }

  /** Lines of a file at a specific commit (e.g. the PR head). */
  async getFileLines(ref: PullRequestRef, filePath: string, sha: string): Promise<string[]> {
    const encodedPath = filePath.split('/').map(encodeURIComponent).join('/');
    const text = await this.client.getText(
      `/repos/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}/contents/${encodedPath}`,
      { ref: sha },
    );
    return text.split(/\r?\n/);
  }

  private async fetchPullRequest(ref: PullRequestRef): Promise<PullRequestResponse> {
    const basePath = `/repos/${encodeURIComponent(ref.owner)}/${encodeURIComponent(ref.repo)}/pulls/${ref.pullNumber}`;

    const [pr, files] = await Promise.all([
      this.client.get<GithubPullRequestPayload>(basePath),
      this.fetchFiles(basePath),
    ]);

    return {
      pullRequest: toPullRequestDetails(ref, pr),
      files: files.map(toChangedFile),
      filesTruncated: pr.changed_files > files.length,
    };
  }

  private async fetchFiles(basePath: string): Promise<GithubPullRequestFilePayload[]> {
    const files: GithubPullRequestFilePayload[] = [];
    for (let page = 1; files.length < MAX_FILES; page++) {
      const batch = await this.client.get<GithubPullRequestFilePayload[]>(`${basePath}/files`, {
        per_page: FILES_PER_PAGE,
        page,
      });
      files.push(...batch);
      if (batch.length < FILES_PER_PAGE) break;
    }
    return files.slice(0, MAX_FILES);
  }
}

function toPullRequestDetails(
  ref: PullRequestRef,
  pr: GithubPullRequestPayload,
): PullRequestDetails {
  return {
    owner: ref.owner,
    repo: ref.repo,
    number: pr.number,
    title: pr.title,
    state: pr.merged || pr.merged_at ? 'merged' : pr.state,
    draft: Boolean(pr.draft),
    author: pr.user?.login ?? null,
    htmlUrl: pr.html_url,
    baseRef: pr.base.ref,
    headRef: pr.head.ref,
    baseSha: pr.base.sha,
    headSha: pr.head.sha,
    createdAt: pr.created_at,
    updatedAt: pr.updated_at,
    commits: pr.commits,
    additions: pr.additions,
    deletions: pr.deletions,
    changedFiles: pr.changed_files,
  };
}

function toChangedFile(file: GithubPullRequestFilePayload): ChangedFile {
  const patch = file.patch ?? null;
  const patchTruncated = patch !== null && patch.length > MAX_PATCH_CHARS;
  return {
    filename: file.filename,
    previousFilename: file.previous_filename ?? null,
    status: FILE_STATUSES.has(file.status as ChangedFileStatus)
      ? (file.status as ChangedFileStatus)
      : 'changed',
    additions: file.additions,
    deletions: file.deletions,
    changes: file.changes,
    patch: patchTruncated ? patch.slice(0, MAX_PATCH_CHARS) : patch,
    patchTruncated,
  };
}
