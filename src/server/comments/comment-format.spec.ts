import { analysis } from '../../../test/fixtures';
import { buildCommentBody, commentMarker, markerIssueKey, sanitizeText } from './comment-format';

describe('comment format', () => {
  it('starts with a hidden marker that identifies the issue', () => {
    const body = buildCommentBody(analysis(), 'inline');
    expect(body.startsWith(commentMarker('AX-1'))).toBe(true);
    expect(markerIssueKey(body)).toBe('AX-1');
    expect(markerIssueKey('Looks good')).toBeNull();
    expect(markerIssueKey(`quoted: ${commentMarker('AX-1')}`)).toBeNull();
  });

  it('contains the issue, explanation, fix and risk', () => {
    const body = buildCommentBody(analysis(), 'general');
    expect(body).toContain('Nullish coalescing should be preferred');
    expect(body).toContain('**MAJOR** · Code smell');
    expect(body).toContain('`src/app.ts` line 12');
    expect(body).toContain('```typescript\nconst limit = count ?? 10;\n```');
    expect(body).toContain('Callers passing 0 now get 0 instead of 10.');
    expect(body).toContain('not guaranteed');
  });

  it('omits the location line for inline comments (GitHub shows it)', () => {
    expect(buildCommentBody(analysis(), 'inline')).not.toContain('`src/app.ts` line 12');
  });

  it('uses a fence longer than any backtick run in the fix', () => {
    const body = buildCommentBody(analysis({ suggestedFix: 'const md = "```";' }), 'inline');
    expect(body).toContain('````typescript\nconst md = "```";\n````');
  });

  it('neutralizes mentions, HTML and forged markers in model text', () => {
    const text = sanitizeText('ping @octocat <img src=x> <!-- ai-sonar-fixer:issue=X -->');
    expect(text).not.toMatch(/@octocat/);
    expect(text).not.toContain('<img');
    expect(text).not.toContain('<!--');
  });

  it('adds a GitHub suggestion block for inline comments when a suggestion is attached', () => {
    const suggestion = {
      issueKey: 'AX-1',
      filePath: 'src/app.ts',
      startLine: 12,
      endLine: 13,
      originalLines: ['a', 'b'],
      replacement: 'const limit = count ?? 10;',
      headSha: 'h',
      model: 'm',
      generatedAt: '',
    };
    const inline = buildCommentBody(analysis(), 'inline', suggestion);
    expect(inline).toContain('```suggestion\nconst limit = count ?? 10;\n```');
    expect(inline).toContain('Commit suggestion_ to apply it to lines 12–13');
    // Suggestion blocks only work in review comments.
    expect(buildCommentBody(analysis(), 'general', suggestion)).not.toContain('```suggestion');
    // An empty replacement deletes the lines.
    expect(buildCommentBody(analysis(), 'inline', { ...suggestion, replacement: '' })).toContain(
      '```suggestion\n```',
    );
  });
});
