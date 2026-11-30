import { NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { PullRequestIssuesResponse, PullRequestResponse, SonarIssue } from '@ai-sonar/shared';
import type { GithubService } from '../github/github.service';
import type { SonarqubeService } from '../sonarqube/sonarqube.service';
import { AiService } from './ai.service';
import type { ClaudeClient } from './claude.client';

const ref = { owner: 'org', repo: 'web', pullNumber: 7 };

const issue: SonarIssue = {
  key: 'AX-1',
  rule: 'typescript:S6606',
  ruleName: 'Nullish coalescing should be preferred',
  severity: 'MAJOR',
  type: 'CODE_SMELL',
  softwareQualities: ['MAINTAINABILITY'],
  message: 'Prefer ?? over ||.',
  filePath: 'src/app.ts',
  line: 11,
  endLine: 11,
  scope: 'changed-lines',
  effort: '5min',
  tags: [],
  codeContext: {
    startLine: 10,
    lines: [
      'function f(count) {',
      '  const token = "ghp_abcdefghijklmnopqrstuvwxyz123456";',
      '  return count || 10;',
      '}',
    ],
  },
  sonarUrl: 'https://sonar.example.com/x',
};

const output = {
  explanation: 'e',
  impact: 'i',
  suggestedFix: 'return count ?? 10;',
  fixExplanation: 'f',
  risk: 'r',
  confidence: 'high' as const,
};

const HEAD_FILE = [
  'function f(count) {',
  '  const token = "ghp_abcdefghijklmnopqrstuvwxyz123456";',
  '  return count || 10;',
  '}',
];

function setup({
  headFile = HEAD_FILE,
  suggestion = { applicable: true, replacement: '  return count ?? 10;', reason: 'Use ??' },
}: {
  headFile?: string[];
  suggestion?: { applicable: boolean; replacement: string; reason: string };
} = {}) {
  const assertConfigured = jest.fn();
  const suggest = jest.fn((prompt: string) => {
    void prompt;
    return Promise.resolve({ output: suggestion, model: 'claude-opus-5-5' });
  });
  const analyze = jest.fn((prompt: string) => {
    void prompt;
    return Promise.resolve({ output, model: 'claude-opus-5-5' });
  });
  const claude = { assertConfigured, analyze, suggest } as unknown as ClaudeClient;
  const sonar = {
    getCachedPullRequestIssues: jest.fn(() =>
      Promise.resolve({ issues: [issue] } as unknown as PullRequestIssuesResponse),
    ),
  } as unknown as SonarqubeService;
  const github = {
    getPullRequest: jest.fn(() =>
      Promise.resolve({
        pullRequest: { headSha: 'head-sha' },
        files: [
          {
            filename: 'src/app.ts',
            status: 'modified',
            // Head lines 10–11 are context, line 12 is added.
            patch:
              '@@ -10,2 +10,3 @@\n function f(count) {\n   const token = "x";\n+  return count || 10;',
          },
        ],
      } as unknown as PullRequestResponse),
    ),
    // PR head version of the file: the fixture code starts at line 10.
    getFileLines: jest.fn(() =>
      Promise.resolve([...Array.from({ length: 9 }, (_, i) => `// line ${i + 1}`), ...headFile]),
    ),
  } as unknown as GithubService;
  return { service: new AiService(claude, sonar, github), analyze, suggest };
}

describe('AiService', () => {
  it('builds the analysis from SonarQube data plus validated model output', async () => {
    const { service, analyze } = setup();

    const result = await service.analyzeIssue(ref, 'AX-1');

    expect(result).toMatchObject({
      issueKey: 'AX-1',
      rule: 'typescript:S6606',
      severity: 'MAJOR',
      filePath: 'src/app.ts',
      lineNumber: 11,
      suggestedFix: 'return count ?? 10;',
      language: 'typescript',
      model: 'claude-opus-5-5',
      redactions: 1,
    });
    const prompt = analyze.mock.calls[0][0];
    expect(prompt).toContain('rule: typescript:S6606');
    expect(prompt).toContain('>   11 |   const token');
    expect(prompt).toContain('<diff>\n@@ -10,2 +10,3 @@');
    expect(prompt).not.toContain('ghp_abcdefghijklmnopqrstuvwxyz123456');
    expect(service.getCachedAnalysis(ref, 'AX-1')?.analysis).toEqual(result);
  });

  it('rejects issues that are not among the PR issues', async () => {
    const { service, analyze } = setup();
    await expect(service.analyzeIssue(ref, 'OTHER')).rejects.toBeInstanceOf(NotFoundException);
    expect(analyze).not.toHaveBeenCalled();
  });

  describe('prepareCommitSuggestion', () => {
    // The fixture issue is on line 11 (the token line); point it at line 12 (`count || 10`).
    beforeAll(() => {
      issue.line = 12;
      issue.endLine = 12;
    });

    it('requires an existing analysis', async () => {
      const { service, suggest } = setup();
      await expect(service.prepareCommitSuggestion(ref, 'AX-1')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(suggest).not.toHaveBeenCalled();
    });

    it('returns an exact replacement for the issue lines at the PR head', async () => {
      const { service, suggest } = setup();
      await service.analyzeIssue(ref, 'AX-1');

      const suggestion = await service.prepareCommitSuggestion(ref, 'AX-1');

      expect(suggestion).toMatchObject({
        filePath: 'src/app.ts',
        startLine: 12,
        endLine: 12,
        originalLines: ['  return count || 10;'],
        replacement: '  return count ?? 10;',
        headSha: 'head-sha',
      });
      const prompt = suggest.mock.calls[0][0];
      expect(prompt).toContain('<target_lines start="12" end="12">');
      expect(prompt).not.toContain('ghp_abcdefghijklmnopqrstuvwxyz123456');
      expect(service.getCachedAnalysis(ref, 'AX-1')?.suggestion).toEqual(suggestion);
    });

    it('refuses when the PR head differs from what SonarQube analyzed', async () => {
      const { service, suggest } = setup({
        headFile: ['function f(count) {', '  const token = "x";', '  return count || 20;', '}'],
      });
      await service.analyzeIssue(ref, 'AX-1');
      await expect(service.prepareCommitSuggestion(ref, 'AX-1')).rejects.toThrow(
        /differs from what SonarQube analyzed/,
      );
      expect(suggest).not.toHaveBeenCalled();
    });

    it('refuses lines outside the PR diff', async () => {
      const { service } = setup();
      await service.analyzeIssue(ref, 'AX-1');
      issue.line = 9;
      issue.endLine = 9;
      await expect(service.prepareCommitSuggestion(ref, 'AX-1')).rejects.toThrow(/not available/);
      issue.line = 12;
      issue.endLine = 12;
    });

    it('passes on Claude’s reason when a one-click fix is not applicable', async () => {
      const { service } = setup({
        suggestion: {
          applicable: false,
          replacement: '',
          reason: 'The variable is declared elsewhere.',
        },
      });
      await service.analyzeIssue(ref, 'AX-1');
      const failure = (await service
        .prepareCommitSuggestion(ref, 'AX-1')
        .catch((e: unknown) => e)) as UnprocessableEntityException;
      expect(failure).toBeInstanceOf(UnprocessableEntityException);
      expect(failure.message).toMatch(/declared elsewhere/);
    });

    it('rejects a no-op replacement', async () => {
      const { service } = setup({
        suggestion: { applicable: true, replacement: '  return count || 10;\n', reason: '' },
      });
      await service.analyzeIssue(ref, 'AX-1');
      await expect(service.prepareCommitSuggestion(ref, 'AX-1')).rejects.toThrow(/identical/);
    });
  });
});
