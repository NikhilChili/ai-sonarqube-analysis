'use client';

import { ChevronRight, FileCode } from 'lucide-react';
import type { ChangedFile, ChangedFileStatus } from '@ai-sonar/shared';
import { EmptyState } from '@/components/empty-state';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useAnalysis } from '@/lib/analysis-context';
import { cn } from '@/lib/utils';
import { DiffView } from './diff-view';

const STATUS_STYLES: Partial<Record<ChangedFileStatus, string>> = {
  added: 'bg-emerald-100 text-emerald-800',
  removed: 'bg-red-100 text-red-800',
  renamed: 'bg-violet-100 text-violet-800',
  modified: 'bg-amber-100 text-amber-800',
};

function FileRow({ file }: { file: ChangedFile }) {
  return (
    <li>
      <details className="group rounded-md border bg-background">
        <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm [&::-webkit-details-marker]:hidden">
          <ChevronRight
            className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90"
            aria-hidden
          />
          <Badge
            className={cn('capitalize', STATUS_STYLES[file.status] ?? 'bg-muted text-foreground')}
          >
            {file.status}
          </Badge>
          <span className="min-w-0 flex-1 truncate font-mono text-xs" title={file.filename}>
            {file.previousFilename && file.previousFilename !== file.filename && (
              <span className="text-muted-foreground">{file.previousFilename} → </span>
            )}
            {file.filename}
          </span>
          <span className="shrink-0 font-mono text-xs tabular-nums">
            <span className="text-emerald-700">+{file.additions}</span>{' '}
            <span className="text-red-700">−{file.deletions}</span>
          </span>
        </summary>
        <div className="space-y-2 border-t p-3">
          {file.patch ? (
            <>
              <DiffView patch={file.patch} />
              {file.patchTruncated && (
                <p className="text-xs text-muted-foreground">
                  Diff shortened for display. View the full diff on GitHub.
                </p>
              )}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              No diff available (binary file, rename only, or too large for GitHub to display).
            </p>
          )}
        </div>
      </details>
    </li>
  );
}

export function ChangedFilesCard() {
  const { pullRequest } = useAnalysis();
  if (pullRequest.status !== 'success') return null;

  const { files, filesTruncated, pullRequest: pr } = pullRequest.data;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Changed files</CardTitle>
        <CardDescription>
          {files.length} of {pr.changedFiles} file{pr.changedFiles === 1 ? '' : 's'} loaded. Expand
          a file to view its diff.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {files.length === 0 ? (
          <EmptyState
            icon={FileCode}
            title="No changed files"
            description="This Pull Request has no file changes."
          />
        ) : (
          <ul className="space-y-2">
            {files.map((file) => (
              <FileRow key={file.filename} file={file} />
            ))}
          </ul>
        )}
        {filesTruncated && (
          <p className="text-xs text-muted-foreground">
            Only the first {files.length} files are shown. Large Pull Requests are capped to keep
            analysis focused.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
