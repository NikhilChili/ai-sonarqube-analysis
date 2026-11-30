import type { IssueAnalysis } from '@ai-sonar/shared';

/** Shared test data for unit tests. */
export const analysis = (overrides: Partial<IssueAnalysis> = {}): IssueAnalysis => ({
  issueKey: 'AX-1',
  rule: 'typescript:S6606',
  ruleName: 'Nullish coalescing should be preferred',
  severity: 'MAJOR',
  type: 'CODE_SMELL',
  message: 'Prefer using nullish coalescing operator (`??`) instead of a logical or (`||`).',
  filePath: 'src/app.ts',
  lineNumber: 12,
  endLine: 12,
  sonarUrl: 'https://sonar.example.com/project/issues?id=web&open=AX-1',
  explanation: '`count || 10` also replaces 0.',
  impact: 'A legitimate 0 becomes 10.',
  suggestedFix: 'const limit = count ?? 10;',
  fixExplanation: '`??` only falls back on null/undefined.',
  risk: 'Callers passing 0 now get 0 instead of 10.',
  confidence: 'high',
  language: 'typescript',
  model: 'claude-opus-5-5',
  generatedAt: '2026-11-04T00:00:00Z',
  redactions: 0,
  ...overrides,
});
