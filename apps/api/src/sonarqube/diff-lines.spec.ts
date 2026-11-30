import {
  commentableLines,
  hunksTouching,
  parseChangedLines,
  touchesChangedLines,
} from './diff-lines';

const patch = [
  '@@ -10,4 +10,5 @@ function a() {',
  ' context10',
  '-removed11',
  '+added11',
  '+added12',
  ' context12/13',
  '@@ -40,2 +41,1 @@',
  '-removed40',
  ' context41/41',
  '\\ No newline at end of file',
].join('\n');

describe('parseChangedLines', () => {
  it('tracks added (new side) and removed (old side) line numbers across hunks', () => {
    const { added, removed } = parseChangedLines(patch);
    expect([...added]).toEqual([11, 12]);
    expect([...removed]).toEqual([11, 40]);
  });

  it('detects whether a line range touches changed lines', () => {
    const changed = parseChangedLines(patch);
    expect(touchesChangedLines(changed, 12, 12)).toBe(true);
    expect(touchesChangedLines(changed, 40, 40)).toBe(true);
    expect(touchesChangedLines(changed, 13, 20)).toBe(false);
    expect(touchesChangedLines(changed, 1, 10)).toBe(false);
  });
});

describe('commentableLines', () => {
  it('returns head-side added and context lines inside hunks', () => {
    expect([...commentableLines(patch)]).toEqual([10, 11, 12, 13, 41]);
  });
});

describe('hunksTouching', () => {
  it('returns only the hunks overlapping the range', () => {
    const result = hunksTouching(patch, 40, 40);
    expect(result.startsWith('@@ -40,2 +41,1 @@')).toBe(true);
    expect(result).not.toContain('added11');
  });

  it('caps very long hunks', () => {
    const long = [
      '@@ -1,200 +1,200 @@',
      ...Array.from({ length: 200 }, (_, i) => ` line${i}`),
    ].join('\n');
    expect(hunksTouching(long, 5, 5, 10).split('\n')).toHaveLength(11);
  });
});
