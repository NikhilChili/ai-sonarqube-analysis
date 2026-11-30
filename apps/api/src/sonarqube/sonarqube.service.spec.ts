import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { PullRequestResponse } from '@ai-sonar/shared';
import type { Env } from '../config/env.validation';
import type { GithubService } from '../github/github.service';
import type { SonarqubeClient } from './sonarqube.client';
import { SonarqubeService } from './sonarqube.service';
import type { SonarIssuePayload } from './sonarqube.types';

const ref = { owner: 'Org', repo: 'web', pullNumber: 12 };

const prResponse: PullRequestResponse = {
  pullRequest: {
    owner: 'Org',
    repo: 'web',
    number: 12,
    title: 'Change',
    state: 'open',
    draft: false,
    author: 'dev',
    htmlUrl: 'https://github.com/Org/web/pull/12',
    baseRef: 'main',
    headRef: 'feature',
    baseSha: 'b',
    headSha: 'h',
    createdAt: '',
    updatedAt: '',
    commits: 1,
    additions: 2,
    deletions: 1,
    changedFiles: 2,
  },
  files: [
    {
      filename: 'src/app.ts',
      previousFilename: null,
      status: 'modified',
      additions: 2,
      deletions: 1,
      changes: 3,
      patch: '@@ -10,3 +10,4 @@\n ctx\n-old\n+new\n+new2\n ctx',
      patchTruncated: false,
    },
    {
      filename: 'assets/logo.png',
      previousFilename: null,
      status: 'added',
      additions: 0,
      deletions: 0,
      changes: 0,
      patch: null,
      patchTruncated: false,
    },
  ],
  filesTruncated: false,
};

const issue = (key: string, overrides: Partial<SonarIssuePayload> = {}): SonarIssuePayload => ({
  key,
  rule: 'typescript:S1234',
  severity: 'MAJOR',
  type: 'CODE_SMELL',
  component: 'web-key:src/app.ts',
  line: 11,
  textRange: { startLine: 11, endLine: 11 },
  message: `message ${key}`,
  ...overrides,
});

const source = Array.from({ length: 30 }, (_, i) => `line ${i + 1}`).join('\n');

interface SetupOptions {
  env?: Record<string, unknown>;
  configured?: boolean;
  pullRequests?: { key: string; analysisDate?: string }[] | null;
  issues?: SonarIssuePayload[];
  text?: string | null;
  knownFiles?: string[];
  /** Simulates an analysis token: `components/show` is denied (returns null). */
  componentsDenied?: boolean;
  /** Simulates a project key that does not exist (`project_branches/list` 404). */
  projectMissing?: boolean;
  /** Files GitHub can serve, keyed by `${sha}:${path}`. */
  githubFiles?: Record<string, string>;
}

function setup({
  env = { SONARQUBE_PROJECT_KEY: 'web-key' },
  configured = true,
  pullRequests = null,
  issues = [],
  text = source,
  knownFiles = ['web-key:src/app.ts'],
  componentsDenied = false,
  projectMissing = false,
  githubFiles = {},
}: SetupOptions = {}) {
  const getJson = jest.fn((path: string) => {
    if (path === '/api/issues/search') {
      return Promise.resolve({
        paging: { pageIndex: 1, pageSize: 500, total: issues.length + 100 },
        issues,
        rules: [{ key: 'typescript:S1234', name: 'Functions should not be too complex' }],
        components: [{ key: 'web-key:src/app.ts', path: 'src/app.ts', qualifier: 'FIL' }],
      });
    }
    return Promise.reject(new Error(`unexpected ${path}`));
  });
  const getJsonOrNull = jest.fn((path: string, params?: Record<string, unknown>) => {
    if (path === '/api/project_pull_requests/list') {
      return Promise.resolve(pullRequests ? { pullRequests } : null);
    }
    if (path === '/api/components/show') {
      if (componentsDenied) return Promise.resolve(null);
      const component = String(params?.component);
      if (component === 'web-key')
        return Promise.resolve({ component: { key: 'web-key', name: 'Web UAT' } });
      return Promise.resolve(
        knownFiles.includes(component) ? { component: { key: component } } : null,
      );
    }
    if (path === '/api/project_branches/list') {
      if (projectMissing) return Promise.resolve(null);
      return Promise.resolve({
        branches: [{ name: 'uat', isMain: true, analysisDate: '2026-11-03T07:41:00+0000' }],
      });
    }
    return Promise.resolve(null);
  });
  const getTextOrNull = jest.fn(() => Promise.resolve(text));
  const client = {
    isConfigured: configured,
    baseUrl: 'https://sonar.example.com',
    getJson,
    getJsonOrNull,
    getJsonIfPermitted: getJsonOrNull,
    getTextOrNull,
  } as unknown as SonarqubeClient;
  const getFileLines = jest.fn((_ref: unknown, path: string, sha: string) => {
    const text = githubFiles[`${sha}:${path}`];
    return text === undefined
      ? Promise.reject(new Error('not found'))
      : Promise.resolve(text.split('\n'));
  });
  const github = {
    getPullRequest: jest.fn(() => Promise.resolve(prResponse)),
    getFileLines,
  } as unknown as GithubService;
  const config = { get: (key: string) => env[key] } as unknown as ConfigService<Env, true>;
  return {
    service: new SonarqubeService(client, github, config),
    getJson,
    getTextOrNull,
    getFileLines,
  };
}

describe('SonarqubeService', () => {
  it('fails with 503 when SonarQube is not configured', async () => {
    const { service } = setup({ configured: false });
    await expect(service.getPullRequestIssues(ref)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('fails with 400 when no project key is configured for the repository', async () => {
    const { service } = setup({ env: {} });
    await expect(service.getPullRequestIssues(ref)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('prefers SONARQUBE_PROJECT_MAP over SONARQUBE_PROJECT_KEY', async () => {
    const { service, getJson } = setup({
      env: { SONARQUBE_PROJECT_KEY: 'default', SONARQUBE_PROJECT_MAP: { 'org/web': 'mapped' } },
    });
    const result = await service.getPullRequestIssues(ref);
    expect(result.projectKey).toBe('mapped');
    expect((getJson.mock.calls[0] as unknown[])[1]).toMatchObject({ componentKeys: 'mapped' });
  });

  describe('branch mode (Community Edition)', () => {
    it('keeps only issues on lines changed by the PR', async () => {
      const { service } = setup({
        issues: [
          issue('on-changed-line', { severity: 'CRITICAL' }),
          issue('elsewhere', { line: 25, textRange: { startLine: 25, endLine: 25 } }),
          issue('other-file', { component: 'web-key:src/untouched.ts' }),
          issue('binary', {
            component: 'web-key:assets/logo.png',
            line: undefined,
            textRange: undefined,
          }),
        ],
      });

      const result = await service.getPullRequestIssues(ref);

      expect(result.mode).toBe('branch');
      expect(result.analyzedBranch).toBe('uat');
      expect(result.projectIssueTotal).toBe(104);
      // "elsewhere" (unchanged line), "other-file" and the file-level "binary" issue are excluded.
      expect(result.issues.map((i) => [i.key, i.scope])).toEqual([
        ['on-changed-line', 'changed-lines'],
      ]);
      expect(result.projectName).toBe('Web UAT');
      expect(result.notes.join(' ')).toMatch(/Developer Edition/);
      expect(result.notes.join(' ')).toMatch(/project “Web UAT”/);
      // Branch names are not meaningful without branch analysis, so no mismatch note.
      expect(result.notes.join(' ')).not.toMatch(/targets/);
    });

    it('maps issue details, rule names, code context and links', async () => {
      const { service, getTextOrNull } = setup({ issues: [issue('AX1')] });

      const [mapped] = (await service.getPullRequestIssues(ref)).issues;

      expect(mapped).toMatchObject({
        key: 'AX1',
        rule: 'typescript:S1234',
        ruleName: 'Functions should not be too complex',
        severity: 'MAJOR',
        type: 'CODE_SMELL',
        softwareQualities: ['MAINTAINABILITY'],
        filePath: 'src/app.ts',
        line: 11,
        endLine: 11,
        sonarUrl: 'https://sonar.example.com/project/issues?id=web-key&open=AX1',
      });
      expect(mapped.codeContext).toEqual({
        startLine: 6,
        lines: [
          'line 6',
          'line 7',
          'line 8',
          'line 9',
          'line 10',
          'line 11',
          'line 12',
          'line 13',
          'line 14',
          'line 15',
          'line 16',
        ],
      });
      expect(getTextOrNull).toHaveBeenCalledWith('/api/sources/raw', { key: 'web-key:src/app.ts' });
    });

    it('derives severity, type and qualities from impacts when legacy fields are absent', async () => {
      const { service } = setup({
        issues: [
          issue('mqr', {
            severity: undefined,
            type: undefined,
            impacts: [
              { softwareQuality: 'SECURITY', severity: 'HIGH' },
              { softwareQuality: 'RELIABILITY', severity: 'LOW' },
            ],
          }),
        ],
      });
      const [mapped] = (await service.getPullRequestIssues(ref)).issues;
      expect(mapped.severity).toBe('CRITICAL');
      expect(mapped.type).toBe('VULNERABILITY');
      expect(mapped.softwareQualities).toEqual(['SECURITY', 'RELIABILITY']);
    });

    it('hints at SONARQUBE_PROJECT_MAP when no PR file exists in the project', async () => {
      const { service } = setup({ issues: [], knownFiles: [] });
      const result = await service.getPullRequestIssues(ref);
      expect(result.issues).toHaveLength(0);
      expect(result.notes.join(' ')).toMatch(
        /SONARQUBE_PROJECT_MAP \(e\.g\. Org\/web=<projectKey>\)/,
      );
    });

    it('does not hint at a mis-mapping when the files exist but have no issues', async () => {
      const { service } = setup({ issues: [] });
      const result = await service.getPullRequestIssues(ref);
      expect(result.notes.join(' ')).not.toMatch(/SONARQUBE_PROJECT_MAP/);
    });

    it('does not hint at a mis-mapping when the changed files have issues off the changed lines', async () => {
      const { service } = setup({
        issues: [issue('elsewhere', { line: 25, textRange: { startLine: 25, endLine: 25 } })],
        knownFiles: [],
      });
      const result = await service.getPullRequestIssues(ref);
      expect(result.notes.join(' ')).not.toMatch(/SONARQUBE_PROJECT_MAP/);
    });

    it('notes when source code is unavailable from SonarQube and GitHub', async () => {
      const { service } = setup({ issues: [issue('AX1')], text: null });
      const result = await service.getPullRequestIssues(ref);
      expect(result.issues[0].codeContext).toBeNull();
      expect(result.notes.join(' ')).toMatch(/Source code context is unavailable/);
    });

    it('reports a project key that does not exist instead of a per-file mismatch', async () => {
      const { service } = setup({ issues: [], projectMissing: true, knownFiles: [] });
      const notes = (await service.getPullRequestIssues(ref)).notes.join(' ');
      expect(notes).toMatch(/SonarQube project “web-key” was not found/);
      expect(notes).not.toMatch(/None of this PR’s files/);
    });
  });

  describe('with an analysis token (components and source denied)', () => {
    it('still returns issues, using the project key as the label', async () => {
      const { service } = setup({ issues: [issue('AX1')], componentsDenied: true, text: null });
      const result = await service.getPullRequestIssues(ref);
      expect(result.issues.map((i) => i.key)).toEqual(['AX1']);
      expect(result.projectName).toBeNull();
      expect(result.notes.join(' ')).toMatch(/project “web-key”/);
    });

    it('does not claim the PR files are missing when the file check is denied', async () => {
      const { service } = setup({ issues: [], componentsDenied: true });
      const result = await service.getPullRequestIssues(ref);
      expect(result.notes.join(' ')).not.toMatch(/None of this PR’s files/);
    });

    it('reads code context from GitHub, preferring the base commit in branch mode', async () => {
      const { service, getFileLines, getTextOrNull } = setup({
        issues: [issue('AX1')],
        componentsDenied: true,
        text: null,
        githubFiles: { 'b:src/app.ts': source },
      });
      const result = await service.getPullRequestIssues(ref);
      expect(result.issues[0].codeContext).toMatchObject({ startLine: 6 });
      expect(result.issues[0].codeContext?.lines[5]).toBe('line 11');
      expect(getTextOrNull).toHaveBeenCalledTimes(1);
      expect(getFileLines).toHaveBeenCalledWith(ref, 'src/app.ts', 'b');
      expect(result.notes.join(' ')).toMatch(/read from GitHub/);
    });

    it('falls back to the head commit for files added by the PR', async () => {
      const { service, getFileLines } = setup({
        issues: [issue('AX1')],
        text: null,
        githubFiles: { 'h:src/app.ts': source },
      });
      const result = await service.getPullRequestIssues(ref);
      expect(result.issues[0].codeContext).not.toBeNull();
      expect(getFileLines.mock.calls.map((c) => c[2])).toEqual(['b', 'h']);
    });
  });

  describe('pull-request mode', () => {
    it('notes a base-branch mismatch only when branch analysis is supported', async () => {
      const { service } = setup({ pullRequests: [{ key: '99' }], issues: [issue('AX1')] });
      const result = await service.getPullRequestIssues(ref);
      expect(result.mode).toBe('branch');
      expect(result.notes.join(' ')).toMatch(/not analyzed this Pull Request yet/);
      expect(result.notes.join(' ')).toMatch(/targets “main”, but SonarQube analyzed “uat”/);
    });

    it('uses the PR analysis when SonarQube has analyzed this PR', async () => {
      const { service, getJson, getTextOrNull } = setup({
        pullRequests: [{ key: '12', analysisDate: '2026-11-03T10:00:00+0000' }],
        issues: [issue('new-1', { component: 'web-key:src/elsewhere.ts' })],
      });

      const result = await service.getPullRequestIssues(ref);

      expect(result.mode).toBe('pull-request');
      expect(result.issues).toHaveLength(1);
      expect(result.issues[0]).toMatchObject({
        scope: 'pull-request',
        filePath: 'src/elsewhere.ts',
      });
      expect(result.issues[0].sonarUrl).toContain('pullRequest=12');
      expect((getJson.mock.calls[0] as unknown[])[1]).toMatchObject({ pullRequest: '12' });
      expect(getTextOrNull).toHaveBeenCalledWith('/api/sources/raw', {
        key: 'web-key:src/elsewhere.ts',
        pullRequest: '12',
      });
    });
  });
});
