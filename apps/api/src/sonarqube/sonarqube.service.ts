import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ISSUE_SCOPES,
  SONAR_ISSUE_TYPES,
  SONAR_SEVERITIES,
  type ChangedFile,
  type CodeContext,
  type IssueScope,
  type PullRequestIssuesResponse,
  type PullRequestRef,
  type SonarIssue,
  type SonarIssueType,
  type SonarSeverity,
  type SonarSoftwareQuality,
} from '@ai-sonar/shared';
import { userCacheScope } from '../auth/request-context';
import type { Env } from '../config/env.validation';
import { GithubService } from '../github/github.service';
import { parseChangedLines, touchesChangedLines, type ChangedLines } from './diff-lines';
import { SonarqubeClient } from './sonarqube.client';
import type {
  SonarIssuePayload,
  SonarComponentShowPayload,
  SonarIssuesSearchPayload,
  SonarProjectBranchesPayload,
  SonarProjectPullRequestsPayload,
} from './sonarqube.types';

const PAGE_SIZE = 500;
/** SonarQube caps searches at 10,000 results; we stop earlier to bound latency. */
const MAX_PAGES = 10;
/** Upper bound on issues returned to the client. */
export const MAX_ISSUES = 500;
/** Lines of source shown before/after an issue. */
export const CONTEXT_LINES = 5;
const MAX_CONTEXT_SPAN = 40;
export const MAX_CONTEXT_LINE_CHARS = 500;
const MAX_SOURCE_FILES = 50;
const SOURCE_CONCURRENCY = 4;

const IMPACT_TO_SEVERITY: Record<string, SonarSeverity> = {
  BLOCKER: 'BLOCKER',
  HIGH: 'CRITICAL',
  MEDIUM: 'MAJOR',
  LOW: 'MINOR',
  INFO: 'INFO',
};
const TYPE_TO_QUALITY: Record<SonarIssueType, SonarSoftwareQuality> = {
  BUG: 'RELIABILITY',
  VULNERABILITY: 'SECURITY',
  CODE_SMELL: 'MAINTAINABILITY',
};

interface Matched {
  payload: SonarIssuePayload;
  filePath: string;
  scope: IssueScope;
}

/** Issues are reused by follow-up requests (AI analysis, comments) for a while. */
const ISSUES_CACHE_TTL_MS = 30 * 60_000;
const ISSUES_CACHE_MAX_ENTRIES = 50;

@Injectable()
export class SonarqubeService {
  private readonly cache = new Map<
    string,
    { expiresAt: number; value: PullRequestIssuesResponse }
  >();

  constructor(
    private readonly client: SonarqubeClient,
    private readonly github: GithubService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** Fresh issues for a PR (also refreshes the cache used by follow-up requests). */
  async getPullRequestIssues(ref: PullRequestRef): Promise<PullRequestIssuesResponse> {
    const value = await this.fetchPullRequestIssues(ref);
    const key = cacheKey(ref);
    this.cache.delete(key);
    this.cache.set(key, { expiresAt: Date.now() + ISSUES_CACHE_TTL_MS, value });
    if (this.cache.size > ISSUES_CACHE_MAX_ENTRIES)
      this.cache.delete(this.cache.keys().next().value!);
    return value;
  }

  /** Issues from the last load within the cache window, or freshly fetched. */
  async getCachedPullRequestIssues(ref: PullRequestRef): Promise<PullRequestIssuesResponse> {
    const cached = this.cache.get(cacheKey(ref));
    return cached && cached.expiresAt > Date.now() ? cached.value : this.getPullRequestIssues(ref);
  }

  private async fetchPullRequestIssues(ref: PullRequestRef): Promise<PullRequestIssuesResponse> {
    if (!this.client.isConfigured) {
      throw new ServiceUnavailableException(
        'SonarQube is not configured. Set SONARQUBE_URL and SONARQUBE_TOKEN on the backend.',
      );
    }
    const projectKey = this.resolveProjectKey(ref);
    const { pullRequest, files } = await this.github.getPullRequest(ref);
    const notes: string[] = [];

    // PR analysis exists only in Developer Edition and above; Community Edition returns 404 here.
    // Both lookups are optional: analysis tokens (`sqa_…`) may be denied them while issues still load.
    const [prList, project] = await Promise.all([
      this.client.getJsonIfPermitted<SonarProjectPullRequestsPayload>(
        '/api/project_pull_requests/list',
        {
          project: projectKey,
        },
      ),
      this.client.getJsonIfPermitted<SonarComponentShowPayload>('/api/components/show', {
        component: projectKey,
      }),
    ]);
    const projectName = project?.component.name ?? null;
    const projectLabel = projectName ? `“${projectName}”` : `“${projectKey}”`;
    const prAnalysis = prList?.pullRequests.find((pr) => pr.key === String(ref.pullNumber));

    let mode: PullRequestIssuesResponse['mode'];
    let analyzedBranch: string | null = null;
    let analysisDate: string | null = null;
    let projectMissing = false;
    const extraParams: Record<string, string> = {};

    if (prAnalysis) {
      mode = 'pull-request';
      analysisDate = prAnalysis.analysisDate ?? null;
      extraParams.pullRequest = prAnalysis.key;
      notes.push('Issues come from SonarQube’s analysis of this Pull Request.');
    } else {
      mode = 'branch';
      const branches = await this.client.getJsonOrNull<SonarProjectBranchesPayload>(
        '/api/project_branches/list',
        { project: projectKey },
      );
      // Every edition serves this endpoint and analysis tokens may call it, so 404 means a bad project key.
      projectMissing = branches === null;
      const main = branches?.branches.find((branch) => branch.isMain);
      analyzedBranch = main?.name ?? null;
      analysisDate = main?.analysisDate ?? null;
      if (projectMissing) {
        notes.push(
          `SonarQube project “${projectKey}” was not found. Set SONARQUBE_PROJECT_MAP to the project key shown in SonarQube (e.g. ${ref.owner}/${ref.repo}=<projectKey>).`,
        );
      }
      notes.push(
        prList
          ? 'SonarQube has not analyzed this Pull Request yet.'
          : 'SonarQube Pull Request analysis is not available on this server (it requires Developer Edition or above).',
        `Showing existing issues from the latest analysis of SonarQube project ${projectLabel}${analysisDate ? ` (${analysisDate.slice(0, 10)})` : ''} that are on lines changed by this PR. Issues introduced by the PR appear after it is merged and analyzed.`,
      );
      // Branch names are only meaningful where SonarQube supports branch/PR analysis.
      if (prList && analyzedBranch && analyzedBranch !== pullRequest.baseRef) {
        notes.push(
          `This PR targets “${pullRequest.baseRef}”, but SonarQube analyzed “${analyzedBranch}”, so line matches are approximate.`,
        );
      }
    }

    const search = await this.searchIssues(projectKey, extraParams);
    const { matched, inChangedFiles } =
      mode === 'pull-request'
        ? {
            matched: search.issues.map((issue) => this.asPullRequestIssue(issue, search, files)),
            inChangedFiles: search.issues.length,
          }
        : this.matchToChangedLines(search, files);
    matched.sort(compareMatched);

    // The per-file check needs `components/show`; skip it when the token cannot read the project
    // there (it would report every file as missing) or when the project itself is missing.
    if (
      mode === 'branch' &&
      !projectMissing &&
      project !== null &&
      inChangedFiles === 0 &&
      (await this.noFilesInProject(projectKey, files))
    ) {
      notes.push(
        `None of this PR’s files were found in SonarQube project ${projectLabel}. If ${ref.owner}/${ref.repo} is analyzed under a different project, set SONARQUBE_PROJECT_MAP (e.g. ${ref.owner}/${ref.repo}=<projectKey>).`,
      );
    }

    const limited = matched.slice(0, MAX_ISSUES);
    // Branch mode: SonarQube usually analyzed the target branch, so read the base version first;
    // files added by the PR only exist at the head.
    const githubShas =
      mode === 'pull-request' ? [pullRequest.headSha] : [pullRequest.baseSha, pullRequest.headSha];
    const { sources: contexts, fromGithub } = await this.loadContexts(
      limited,
      extraParams,
      ref,
      githubShas,
    );
    if (limited.some((m) => hasLine(m.payload)) && contexts.size === 0) {
      notes.push(
        'Source code context is unavailable: the SonarQube token cannot read source code and the files could not be read from GitHub.',
      );
    } else if (fromGithub > 0) {
      notes.push(
        `Code context for ${fromGithub} file${fromGithub === 1 ? '' : 's'} is read from GitHub because the SonarQube token cannot read source code; it may differ slightly from the analyzed version.`,
      );
    }

    return {
      projectKey,
      projectName,
      mode,
      analyzedBranch,
      analysisDate,
      projectIssueTotal: search.total,
      issues: limited.map((m) =>
        this.toIssue(m, search.ruleNames, contexts, projectKey, extraParams),
      ),
      truncated: search.truncated || matched.length > limited.length,
      notes,
    };
  }

  /** True when none of (up to 3 of) the PR's files exist in the SonarQube project – a likely mis-mapping. */
  private async noFilesInProject(projectKey: string, files: ChangedFile[]): Promise<boolean> {
    const sample = files.filter((file) => file.status !== 'removed').slice(0, 3);
    if (sample.length === 0) return false;
    const found = await Promise.all(
      sample.map((file) =>
        this.client.getJsonOrNull<SonarComponentShowPayload>('/api/components/show', {
          component: `${projectKey}:${file.filename}`,
        }),
      ),
    );
    return found.every((component) => component === null);
  }

  private resolveProjectKey(ref: PullRequestRef): string {
    const map = this.config.get('SONARQUBE_PROJECT_MAP', { infer: true });
    const key =
      map?.[`${ref.owner}/${ref.repo}`.toLowerCase()] ??
      this.config.get('SONARQUBE_PROJECT_KEY', { infer: true });
    if (!key) {
      throw new BadRequestException(
        `No SonarQube project is configured for ${ref.owner}/${ref.repo}. Set SONARQUBE_PROJECT_KEY or SONARQUBE_PROJECT_MAP on the backend.`,
      );
    }
    return key;
  }

  /** Fetches open issues (paginated) plus rule names and component paths. */
  private async searchIssues(projectKey: string, extraParams: Record<string, string>) {
    const issues: SonarIssuePayload[] = [];
    const ruleNames = new Map<string, string>();
    const componentPaths = new Map<string, string>();
    let total = 0;

    for (let page = 1; page <= MAX_PAGES; page++) {
      const result = await this.client.getJson<SonarIssuesSearchPayload>(
        '/api/issues/search',
        {
          componentKeys: projectKey,
          resolved: 'false',
          additionalFields: 'rules',
          ps: PAGE_SIZE,
          p: page,
          ...extraParams,
        },
        `SonarQube project “${projectKey}” was not found, or the token cannot access it. Check SONARQUBE_PROJECT_KEY.`,
      );
      total = result.paging?.total ?? result.total ?? 0;
      issues.push(...result.issues);
      result.rules?.forEach((rule) => ruleNames.set(rule.key, rule.name));
      result.components?.forEach((c) => c.path && componentPaths.set(c.key, c.path));
      if (result.issues.length < PAGE_SIZE || issues.length >= total) break;
    }

    const componentPath = (component: string) =>
      componentPaths.get(component) ??
      (component.startsWith(`${projectKey}:`) ? component.slice(projectKey.length + 1) : component);

    return { issues, total, ruleNames, componentPath, truncated: issues.length < total };
  }

  private asPullRequestIssue(
    payload: SonarIssuePayload,
    search: { componentPath: (c: string) => string },
    files: ChangedFile[],
  ): Matched {
    const path = search.componentPath(payload.component);
    return {
      payload,
      filePath: findChangedFile(files, path)?.filename ?? path,
      scope: 'pull-request',
    };
  }

  /**
   * Branch mode: keep only issues on lines the PR adds or removes. Also reports how many issues are
   * anywhere in the changed files, to detect a repository mapped to the wrong project.
   */
  private matchToChangedLines(
    search: { issues: SonarIssuePayload[]; componentPath: (c: string) => string },
    files: ChangedFile[],
  ): { matched: Matched[]; inChangedFiles: number } {
    const changedLines = new Map<string, ChangedLines | null>();
    const matched: Matched[] = [];
    let inChangedFiles = 0;

    for (const payload of search.issues) {
      const file = findChangedFile(files, search.componentPath(payload.component));
      if (!file) continue;
      inChangedFiles++;

      if (!changedLines.has(file.filename)) {
        changedLines.set(file.filename, file.patch ? parseChangedLines(file.patch) : null);
      }
      const changed = changedLines.get(file.filename);
      const range = lineRange(payload);
      // File-level issues and files without a diff (binary/too large) cannot be tied to changed lines.
      if (changed && range && touchesChangedLines(changed, range[0], range[1])) {
        matched.push({ payload, filePath: file.filename, scope: 'changed-lines' });
      }
    }
    return { matched, inChangedFiles };
  }

  /**
   * Loads source for files with line-level issues, keyed by SonarQube component. Uses SonarQube's
   * analyzed source when the token may read it, otherwise the file from GitHub at `githubShas`
   * (first one that has it).
   */
  private async loadContexts(
    matched: Matched[],
    extraParams: Record<string, string>,
    ref: PullRequestRef,
    githubShas: string[],
  ): Promise<{ sources: Map<string, string[]>; fromGithub: number }> {
    const filePaths = new Map<string, string>();
    for (const m of matched) {
      if (hasLine(m.payload) && !filePaths.has(m.payload.component))
        filePaths.set(m.payload.component, m.filePath);
    }
    const components = [...filePaths.keys()].slice(0, MAX_SOURCE_FILES);
    const sources = new Map<string, string[]>();
    let fromGithub = 0;
    // After SonarQube refuses source once (e.g. an analysis token), go straight to GitHub.
    let sonarSourceDenied = false;

    for (let i = 0; i < components.length; i += SOURCE_CONCURRENCY) {
      const batch = components.slice(i, i + SOURCE_CONCURRENCY);
      const texts = await Promise.all(
        batch.map(async (key) => {
          if (!sonarSourceDenied) {
            const text = await this.client.getTextOrNull('/api/sources/raw', {
              key,
              ...extraParams,
            });
            if (typeof text === 'string') return { lines: text.split(/\r?\n/), github: false };
            sonarSourceDenied = true;
          }
          const lines = await this.githubLines(ref, filePaths.get(key)!, githubShas);
          return lines ? { lines, github: true } : null;
        }),
      );
      batch.forEach((key, index) => {
        const result = texts[index];
        if (!result) return;
        sources.set(key, result.lines);
        if (result.github) fromGithub++;
      });
    }
    return { sources, fromGithub };
  }

  private async githubLines(
    ref: PullRequestRef,
    filePath: string,
    shas: string[],
  ): Promise<string[] | null> {
    for (const sha of shas) {
      try {
        return await this.github.getFileLines(ref, filePath, sha);
      } catch {
        // Not present at this commit (e.g. added by the PR) or unreadable; try the next one.
      }
    }
    return null;
  }

  private toIssue(
    { payload, filePath, scope }: Matched,
    ruleNames: Map<string, string>,
    sources: Map<string, string[]>,
    projectKey: string,
    extraParams: Record<string, string>,
  ): SonarIssue {
    const range = lineRange(payload);
    const type = issueType(payload);
    const qualities = new Set<SonarSoftwareQuality>(
      (payload.impacts ?? [])
        .map((impact) => impact.softwareQuality as SonarSoftwareQuality)
        .filter(
          (quality) =>
            quality === 'MAINTAINABILITY' || quality === 'RELIABILITY' || quality === 'SECURITY',
        ),
    );
    if (qualities.size === 0) qualities.add(TYPE_TO_QUALITY[type]);

    const link = new URL(`${this.client.baseUrl}/project/issues`);
    link.searchParams.set('id', projectKey);
    link.searchParams.set('open', payload.key);
    if (extraParams.pullRequest) link.searchParams.set('pullRequest', extraParams.pullRequest);

    return {
      key: payload.key,
      rule: payload.rule,
      ruleName: ruleNames.get(payload.rule) ?? null,
      severity: issueSeverity(payload),
      type,
      softwareQualities: [...qualities],
      message: payload.message ?? '',
      filePath,
      line: range?.[0] ?? null,
      endLine: range?.[1] ?? null,
      scope,
      effort: payload.effort ?? null,
      tags: payload.tags ?? [],
      codeContext: range ? codeContext(sources.get(payload.component), range) : null,
      sonarUrl: link.toString(),
    };
  }
}

/** Scoped per user: results include code read with the user's own GitHub token. */
const cacheKey = (ref: PullRequestRef) =>
  userCacheScope() + `${ref.owner}/${ref.repo}#${ref.pullNumber}`.toLowerCase();

/** Matches a SonarQube path to a PR file; tolerates projects analyzed from a sub-directory. */
function findChangedFile(files: ChangedFile[], sonarPath: string): ChangedFile | undefined {
  return (
    files.find((f) => f.filename === sonarPath) ??
    files.find((f) => f.filename.endsWith(`/${sonarPath}`) || sonarPath.endsWith(`/${f.filename}`))
  );
}

function lineRange(payload: SonarIssuePayload): [number, number] | null {
  if (payload.textRange) return [payload.textRange.startLine, payload.textRange.endLine];
  return payload.line ? [payload.line, payload.line] : null;
}

function hasLine(payload: SonarIssuePayload): boolean {
  return lineRange(payload) !== null;
}

function issueSeverity(payload: SonarIssuePayload): SonarSeverity {
  if (SONAR_SEVERITIES.includes(payload.severity as SonarSeverity))
    return payload.severity as SonarSeverity;
  const fromImpacts = (payload.impacts ?? [])
    .map((impact) => IMPACT_TO_SEVERITY[impact.severity])
    .filter(Boolean)
    .sort((a, b) => SONAR_SEVERITIES.indexOf(a) - SONAR_SEVERITIES.indexOf(b));
  return fromImpacts[0] ?? 'INFO';
}

function issueType(payload: SonarIssuePayload): SonarIssueType {
  if (SONAR_ISSUE_TYPES.includes(payload.type as SonarIssueType))
    return payload.type as SonarIssueType;
  const qualities = (payload.impacts ?? []).map((impact) => impact.softwareQuality);
  if (qualities.includes('SECURITY')) return 'VULNERABILITY';
  if (qualities.includes('RELIABILITY')) return 'BUG';
  return 'CODE_SMELL';
}

function codeContext(
  source: string[] | undefined,
  [start, end]: [number, number],
): CodeContext | null {
  if (!source || start < 1 || start > source.length) return null;
  const from = Math.max(1, start - CONTEXT_LINES);
  const to = Math.min(source.length, end + CONTEXT_LINES, from + MAX_CONTEXT_SPAN - 1);
  return {
    startLine: from,
    lines: source.slice(from - 1, to).map((line) => line.slice(0, MAX_CONTEXT_LINE_CHARS)),
  };
}

function compareMatched(a: Matched, b: Matched): number {
  return (
    ISSUE_SCOPES.indexOf(a.scope) - ISSUE_SCOPES.indexOf(b.scope) ||
    SONAR_SEVERITIES.indexOf(issueSeverity(a.payload)) -
      SONAR_SEVERITIES.indexOf(issueSeverity(b.payload)) ||
    a.filePath.localeCompare(b.filePath) ||
    (lineRange(a.payload)?.[0] ?? 0) - (lineRange(b.payload)?.[0] ?? 0)
  );
}
