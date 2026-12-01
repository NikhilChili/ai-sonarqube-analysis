/** Line numbers touched by a unified diff: `added` on the new (head) side, `removed` on the old (base) side. */
export interface ChangedLines {
  added: Set<number>;
  removed: Set<number>;
}

const HUNK_HEADER = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/;
const MAX_RANGE_CHECK = 1_000;

export function parseChangedLines(patch: string): ChangedLines {
  const added = new Set<number>();
  const removed = new Set<number>();
  let oldLine = 0;
  let newLine = 0;

  for (const line of patch.split('\n')) {
    const header = HUNK_HEADER.exec(line);
    if (header) {
      oldLine = Number(header[1]);
      newLine = Number(header[2]);
    } else if (line.startsWith('+')) {
      added.add(newLine++);
    } else if (line.startsWith('-')) {
      removed.add(oldLine++);
    } else if (!line.startsWith('\\')) {
      // Context line ("\ No newline at end of file" markers are skipped).
      oldLine++;
      newLine++;
    }
  }
  return { added, removed };
}

/**
 * True if any line in [start, end] was added or removed. Both sides are checked because the
 * analyzed branch may contain either the base or the merged (head) version of the file.
 */
export function touchesChangedLines(changed: ChangedLines, start: number, end: number): boolean {
  const last = Math.min(end, start + MAX_RANGE_CHECK);
  for (let line = start; line <= last; line++) {
    if (changed.added.has(line) || changed.removed.has(line)) return true;
  }
  return false;
}

/**
 * Head-side line numbers that GitHub accepts for inline review comments: added and context lines
 * inside the diff hunks.
 */
export function commentableLines(patch: string): Set<number> {
  const lines = new Set<number>();
  let newLine = 0;
  let inHunk = false;
  for (const line of patch.split('\n')) {
    const header = HUNK_HEADER.exec(line);
    if (header) {
      newLine = Number(header[2]);
      inHunk = true;
    } else if (!inHunk || line.startsWith('\\')) {
      continue;
    } else if (line.startsWith('-')) {
      // Removed lines exist only on the base side.
    } else {
      lines.add(newLine++);
    }
  }
  return lines;
}

/** The diff hunks of a patch that overlap [start, end] on either side, capped to `maxLines`. */
export function hunksTouching(patch: string, start: number, end: number, maxLines = 80): string {
  const hunks: string[][] = [];
  let current: string[] | null = null;
  for (const line of patch.split('\n')) {
    if (HUNK_HEADER.test(line)) {
      current = [line];
      hunks.push(current);
    } else if (current) {
      current.push(line);
    }
  }

  const overlapping = hunks.filter((hunk) => {
    const header = HUNK_HEADER.exec(hunk[0]);
    if (!header) return false;
    const counts = /^@@ -\d+(?:,(\d+))? \+\d+(?:,(\d+))? @@/.exec(hunk[0]);
    const oldStart = Number(header[1]);
    const newStart = Number(header[2]);
    const oldEnd = oldStart + Math.max(Number(counts?.[1] ?? 1) - 1, 0);
    const newEnd = newStart + Math.max(Number(counts?.[2] ?? 1) - 1, 0);
    return (start <= oldEnd && end >= oldStart) || (start <= newEnd && end >= newStart);
  });

  const lines = overlapping.flat();
  return lines.length > maxLines
    ? [...lines.slice(0, maxLines), '… (diff truncated)'].join('\n')
    : lines.join('\n');
}
