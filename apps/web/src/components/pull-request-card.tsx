'use client';

import { CircleAlert, ExternalLink, GitBranch, GitCommitHorizontal, User } from 'lucide-react';
import type { PullRequestDetails } from '@ai-sonar/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useAnalysis } from '@/lib/analysis-context';
import { cn } from '@/lib/utils';

const STATE_STYLES: Record<PullRequestDetails['state'], string> = {
  open: 'bg-emerald-100 text-emerald-800',
  closed: 'bg-red-100 text-red-800',
  merged: 'bg-violet-100 text-violet-800',
};

const dateFormat = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' });

function StateBadge({ pr }: { pr: PullRequestDetails }) {
  if (pr.draft && pr.state === 'open') return <Badge variant="outline">Draft</Badge>;
  return <Badge className={cn('capitalize', STATE_STYLES[pr.state])}>{pr.state}</Badge>;
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-md border bg-background p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 font-semibold tabular-nums">{children}</dd>
    </div>
  );
}

export function PullRequestCard() {
  const { pullRequest, loadPullRequest } = useAnalysis();

  return (
    <Card aria-busy={pullRequest.status === 'loading'}>
      {pullRequest.status === 'idle' && (
        <>
          <CardHeader>
            <CardTitle>Pull Request</CardTitle>
            <CardDescription>Enter a Pull Request URL above to load its details.</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">No Pull Request selected.</p>
          </CardContent>
        </>
      )}

      {pullRequest.status === 'loading' && (
        <>
          <CardHeader>
            <CardTitle>Pull Request</CardTitle>
            <CardDescription>Fetching details from GitHub…</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Skeleton className="h-6 w-2/3" />
            <Skeleton className="h-4 w-1/2" />
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-16" />
              ))}
            </div>
          </CardContent>
        </>
      )}

      {pullRequest.status === 'error' && (
        <>
          <CardHeader>
            <CardTitle>Pull Request</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3" role="alert">
            <p className="flex items-center gap-2 text-sm font-medium text-destructive">
              <CircleAlert className="size-4 shrink-0" aria-hidden />
              Could not load the Pull Request
            </p>
            <p className="text-sm text-muted-foreground">{pullRequest.message}</p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void loadPullRequest(pullRequest.url)}
            >
              Try again
            </Button>
          </CardContent>
        </>
      )}

      {pullRequest.status === 'success' && <PullRequestSummary pr={pullRequest.data.pullRequest} />}
    </Card>
  );
}

function PullRequestSummary({ pr }: { pr: PullRequestDetails }) {
  return (
    <>
      <CardHeader>
        <CardDescription className="font-mono text-xs">
          {pr.owner}/{pr.repo} #{pr.number}
        </CardDescription>
        <CardTitle className="text-lg leading-snug break-words">{pr.title}</CardTitle>
        <CardAction>
          <Button asChild variant="outline" size="sm">
            <a href={pr.htmlUrl} target="_blank" rel="noopener noreferrer">
              GitHub
              <ExternalLink aria-hidden />
            </a>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
          <StateBadge pr={pr} />
          <span className="flex items-center gap-1">
            <User className="size-4" aria-hidden />
            {pr.author ?? 'unknown'}
          </span>
          <span className="flex min-w-0 items-center gap-1 font-mono text-xs">
            <GitBranch className="size-4 shrink-0" aria-hidden />
            <span className="truncate">{pr.baseRef}</span>
            <span aria-label="from">←</span>
            <span className="truncate">{pr.headRef}</span>
          </span>
          <span className="flex items-center gap-1 font-mono text-xs" title={pr.headSha}>
            <GitCommitHorizontal className="size-4" aria-hidden />
            {pr.headSha.slice(0, 7)}
          </span>
        </div>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="Commits">{pr.commits}</Stat>
          <Stat label="Files changed">{pr.changedFiles}</Stat>
          <Stat label="Additions">
            <span className="text-emerald-700">+{pr.additions}</span>
          </Stat>
          <Stat label="Deletions">
            <span className="text-red-700">−{pr.deletions}</span>
          </Stat>
        </dl>
        <p className="text-xs text-muted-foreground">
          Updated {dateFormat.format(new Date(pr.updatedAt))}
        </p>
      </CardContent>
    </>
  );
}
