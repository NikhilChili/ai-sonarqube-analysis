import { Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { CommitSuggestion, IssueAnalysis, PullRequestRef, SonarIssue } from '@ai-sonar/shared';
import { userCacheScope } from '../auth/request-context';
import { GithubService } from '../github/github.service';
import { commentableLines, hunksTouching } from '../sonarqube/diff-lines';
import { MAX_CONTEXT_LINE_CHARS, SonarqubeService } from '../sonarqube/sonarqube.service';
import {
  buildIssuePrompt,
  buildSuggestionPrompt,
  formatCodeContext,
  languageOf,
} from './ai.prompt';
import { ClaudeClient } from './claude.client';
import { REDACTED, redactSecrets } from './secret-redaction';

/** Analyses are kept in memory (no database) so reviewed results can be posted to GitHub. */
const ANALYSIS_TTL_MS = 60 * 60_000;
const ANALYSIS_CACHE_MAX_ENTRIES = 1_000;
/** GitHub suggestions replace the commented lines; keep them reviewable. */
export const MAX_SUGGESTION_LINES = 30;
const SURROUNDING_LINES = 15;

export interface CachedAnalysis {
  analysis: IssueAnalysis;
  issue: SonarIssue;
  /** Optional one-click suggestion, prepared only on request. */
  suggestion?: CommitSuggestion;
}

const unavailable = (reason: string) =>
  new UnprocessableEntityException(`A one-click suggestion is not available: ${reason}`);

@Injectable()
export class AiService {
  private readonly analyses = new Map<string, { expiresAt: number; value: CachedAnalysis }>();

  constructor(
    private readonly claude: ClaudeClient,
    private readonly sonarqube: SonarqubeService,
    private readonly github: GithubService,
  ) {}

  /** Analyzes one SonarQube issue of the PR with Claude. Only issue data the backend fetched is used. */
  async analyzeIssue(ref: PullRequestRef, issueKey: string): Promise<IssueAnalysis> {
    // Fail fast before any SonarQube/GitHub work when Claude is not configured.
    this.claude.assertConfigured();

    const { issues } = await this.sonarqube.getCachedPullRequestIssues(ref);
    const issue = issues.find((candidate) => candidate.key === issueKey);
    if (!issue) {
      throw new NotFoundException(
        'This issue is not among the SonarQube issues on lines changed by this PR. Reload the issues and try again.',
      );
    }

    const { files } = await this.github.getPullRequest(ref);
    const patch = files.find((file) => file.filename === issue.filePath)?.patch ?? null;
    const diff =
      patch && issue.line !== null
        ? hunksTouching(patch, issue.line, issue.endLine ?? issue.line)
        : null;

    // Send only the minimal context, with secret-looking values removed.
    const code = redactSecrets(formatCodeContext(issue) ?? '');
    const redactedDiff = redactSecrets(diff ?? '');
    const prompt = buildIssuePrompt(issue, code.text || null, redactedDiff.text || null);

    const { output, model } = await this.claude.analyze(prompt);

    const analysis: IssueAnalysis = {
      issueKey: issue.key,
      rule: issue.rule,
      ruleName: issue.ruleName,
      severity: issue.severity,
      type: issue.type,
      message: issue.message,
      filePath: issue.filePath,
      lineNumber: issue.line,
      endLine: issue.endLine,
      sonarUrl: issue.sonarUrl,
      ...output,
      language: languageOf(issue.filePath),
      model,
      generatedAt: new Date().toISOString(),
      redactions: code.count + redactedDiff.count,
    };
    this.store(ref, { analysis, issue });
    return analysis;
  }

  /**
   * Prepares an exact replacement for the issue's lines at the PR head, for a GitHub
   * "Commit suggestion". Only runs when the user asks for it, and only when the lines can be
   * targeted safely.
   */
  async prepareCommitSuggestion(ref: PullRequestRef, issueKey: string): Promise<CommitSuggestion> {
    this.claude.assertConfigured();
    const cached = this.getCachedAnalysis(ref, issueKey);
    if (!cached) {
      throw new NotFoundException(
        'Analyze this issue with Claude first (analyses expire after an hour).',
      );
    }
    const { issue, analysis } = cached;
    if (issue.line === null) throw unavailable('file-level issues have no lines to replace.');
    const startLine = issue.line;
    const endLine = issue.endLine ?? issue.line;
    const lineCount = endLine - startLine + 1;
    if (lineCount > MAX_SUGGESTION_LINES) {
      throw unavailable(
        `the issue spans ${lineCount} lines; suggestions are limited to ${MAX_SUGGESTION_LINES}.`,
      );
    }

    const { pullRequest, files } = await this.github.getPullRequest(ref);
    const file = files.find((candidate) => candidate.filename === issue.filePath);
    if (!file || file.status === 'removed' || !file.patch) {
      throw unavailable('GitHub shows no diff for this file in the PR.');
    }
    const onDiff = commentableLines(file.patch);
    for (let line = startLine; line <= endLine; line++) {
      if (!onDiff.has(line)) {
        throw unavailable(
          `GitHub only allows suggestions on lines shown in the PR diff, and line ${line} is not.`,
        );
      }
    }

    // The PR head must contain exactly the code SonarQube analyzed, or the suggestion could
    // replace the wrong lines.
    const headLines = await this.github.getFileLines(ref, issue.filePath, pullRequest.headSha);
    const originalLines = headLines.slice(startLine - 1, endLine);
    const context = issue.codeContext;
    const analyzed = context?.lines.slice(
      startLine - context.startLine,
      endLine - context.startLine + 1,
    );
    const matches =
      analyzed?.length === lineCount &&
      originalLines.length === lineCount &&
      // Analyzed snippets are capped per line, so compare against the same cap.
      analyzed.every(
        (line, i) => line.trimEnd() === originalLines[i].slice(0, MAX_CONTEXT_LINE_CHARS).trimEnd(),
      );
    if (!matches) {
      throw unavailable(
        'the PR’s version of these lines differs from what SonarQube analyzed, so it cannot be targeted safely.',
      );
    }
    if (redactSecrets(originalLines.join('\n')).count > 0) {
      throw unavailable('these lines contain secret-like values, which are never sent to Claude.');
    }

    const from = Math.max(1, startLine - SURROUNDING_LINES);
    const surrounding = headLines
      .slice(from - 1, endLine + SURROUNDING_LINES)
      .map((line) => redactSecrets(line).text);
    const prompt = buildSuggestionPrompt(analysis, startLine, endLine, originalLines, {
      startLine: from,
      lines: surrounding,
    });

    const { output, model } = await this.claude.suggest(prompt);
    const replacement = output.replacement.replace(/\r\n/g, '\n').replace(/\n+$/, '');
    if (!output.applicable)
      throw unavailable(output.reason || 'Claude could not produce a safe replacement.');
    if (replacement === originalLines.join('\n'))
      throw unavailable('Claude’s replacement is identical to the current code.');
    if (replacement.includes(REDACTED))
      throw unavailable('the replacement contains redacted content.');

    const suggestion: CommitSuggestion = {
      issueKey,
      filePath: issue.filePath,
      startLine,
      endLine,
      originalLines,
      replacement,
      headSha: pullRequest.headSha,
      model,
      generatedAt: new Date().toISOString(),
    };
    cached.suggestion = suggestion;
    return suggestion;
  }

  getCachedAnalysis(ref: PullRequestRef, issueKey: string): CachedAnalysis | null {
    const cached = this.analyses.get(analysisKey(ref, issueKey));
    return cached && cached.expiresAt > Date.now() ? cached.value : null;
  }

  private store(ref: PullRequestRef, value: CachedAnalysis) {
    const key = analysisKey(ref, value.analysis.issueKey);
    this.analyses.delete(key);
    this.analyses.set(key, { expiresAt: Date.now() + ANALYSIS_TTL_MS, value });
    if (this.analyses.size > ANALYSIS_CACHE_MAX_ENTRIES) {
      this.analyses.delete(this.analyses.keys().next().value!);
    }
  }
}

/** Scoped per user: analyses include code the user read with their own GitHub token. */
const analysisKey = (ref: PullRequestRef, issueKey: string) =>
  userCacheScope() + `${ref.owner}/${ref.repo}#${ref.pullNumber}:${issueKey}`.toLowerCase();
