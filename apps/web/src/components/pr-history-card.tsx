'use client';

import { useState } from 'react';
import { ChevronDown, ChevronUp, History, Trash2 } from 'lucide-react';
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
import { useAnalysis } from '@/lib/analysis-context';
import { historyKey, prHistory, usePrHistory, type PrHistoryEntry } from '@/lib/pr-history';
import { cn } from '@/lib/utils';

const COLLAPSED_COUNT = 3;
const relativeTime = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

function timeAgo(iso: string): string {
  const seconds = Math.round((new Date(iso).getTime() - Date.now()) / 1000);
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ['day', 86_400],
    ['hour', 3_600],
    ['minute', 60],
  ];
  for (const [unit, size] of units) {
    if (Math.abs(seconds) >= size) return relativeTime.format(Math.round(seconds / size), unit);
  }
  return 'just now';
}

function HistoryRow({
  entry,
  active,
  disabled,
  onSelect,
}: {
  entry: PrHistoryEntry;
  active: boolean;
  disabled: boolean;
  onSelect: () => void;
}) {
  return (
    <li className="h-14">
      <button
        type="button"
        onClick={onSelect}
        disabled={disabled}
        aria-current={active ? 'true' : undefined}
        title={`Analyze ${entry.owner}/${entry.repo} #${entry.number} again`}
        className={cn(
          'flex h-full w-full items-center gap-2 px-2 text-left transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60',
          active && 'bg-primary/5',
        )}
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{entry.title}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {entry.repo} #{entry.number} · {timeAgo(entry.analyzedAt)}
          </span>
        </span>
        {entry.issueCount !== null && (
          <Badge
            variant={entry.issueCount > 0 ? 'secondary' : 'outline'}
            className="shrink-0 tabular-nums"
            aria-label={`${entry.issueCount} issues on changed lines`}
          >
            {entry.issueCount} {entry.issueCount === 1 ? 'issue' : 'issues'}
          </Badge>
        )}
      </button>
    </li>
  );
}

/** Recently analyzed Pull Requests (stored in this browser only). */
export function PrHistoryCard() {
  const history = usePrHistory();
  const { pullRequest, loadPullRequest } = useAnalysis();
  const [expanded, setExpanded] = useState(false);

  const loading = pullRequest.status === 'loading';
  const activeKey =
    pullRequest.status === 'success'
      ? historyKey(
          pullRequest.data.pullRequest.owner,
          pullRequest.data.pullRequest.repo,
          pullRequest.data.pullRequest.number,
        )
      : null;
  const visible = expanded ? history : history.slice(0, COLLAPSED_COUNT);
  const hiddenCount = history.length - COLLAPSED_COUNT;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Recently analyzed</CardTitle>
        <CardDescription>Stored in this browser only</CardDescription>
        {history.length > 0 && (
          <CardAction>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => {
                prHistory.clear();
                setExpanded(false);
              }}
              aria-label="Clear history"
              title="Clear history"
            >
              <Trash2 />
            </Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="space-y-2">
        {history.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <History className="size-4 shrink-0" aria-hidden />
            No Pull Requests analyzed yet.
          </p>
        ) : (
          <>
            {/* 10 rows × h-14 (3.5rem) = 35rem; longer lists scroll. */}
            <ul
              className={cn(
                '-mx-2 divide-y',
                expanded && 'max-h-[35rem] overflow-y-auto overscroll-contain',
              )}
              aria-label="Recently analyzed Pull Requests"
            >
              {visible.map((entry) => (
                <HistoryRow
                  key={entry.key}
                  entry={entry}
                  active={entry.key === activeKey}
                  disabled={loading}
                  onSelect={() => void loadPullRequest(entry.url)}
                />
              ))}
            </ul>
            {hiddenCount > 0 && (
              <Button
                variant="ghost"
                size="sm"
                className="w-full"
                onClick={() => setExpanded((value) => !value)}
                aria-expanded={expanded}
              >
                {expanded ? <ChevronUp aria-hidden /> : <ChevronDown aria-hidden />}
                {expanded ? 'Show less' : `Show more (${hiddenCount})`}
              </Button>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
