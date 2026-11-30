'use client';

import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronRight,
  CircleAlert,
  ExternalLink,
  Info,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  ISSUE_SCOPES,
  SONAR_ISSUE_TYPES,
  SONAR_SEVERITIES,
  type IssueScope,
  type SonarIssue,
  type SonarIssueType,
  type SonarSeverity,
} from '@ai-sonar/shared';
import { EmptyState } from '@/components/empty-state';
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
import { AiAnalysisView } from './ai-analysis-view';
import { CodeContextView } from './code-context-view';
import { CommitSuggestionSection } from './commit-suggestion-section';
import { SEVERITY_ACCENT } from './severity-summary';

const SEVERITY_BADGE: Record<SonarSeverity, string> = {
  BLOCKER: 'bg-red-100 text-red-800',
  CRITICAL: 'bg-orange-100 text-orange-800',
  MAJOR: 'bg-amber-100 text-amber-800',
  MINOR: 'bg-sky-100 text-sky-800',
  INFO: 'bg-slate-100 text-slate-700',
};

const TYPE_LABEL: Record<SonarIssueType, string> = {
  BUG: 'Bug',
  VULNERABILITY: 'Vulnerability',
  CODE_SMELL: 'Code smell',
};

export const SCOPE_LABEL: Record<IssueScope, { title: string; description: string }> = {
  'pull-request': {
    title: 'New in this Pull Request',
    description: 'Reported by SonarQube’s analysis of this PR.',
  },
  'changed-lines': {
    title: 'On lines changed by this PR',
    description: 'Existing issues on lines this PR adds or removes.',
  },
};

type Filter<T extends string> = T | 'ALL';

function FilterSelect<T extends string>({
  label,
  value,
  options,
  format,
  onChange,
}: {
  label: string;
  value: Filter<T>;
  options: readonly T[];
  format: (option: T) => string;
  onChange: (value: Filter<T>) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
      {label}
      <select
        value={value}
        onChange={(event) => onChange(event.target.value as Filter<T>)}
        className="h-8 rounded-md border bg-background px-2 text-sm text-foreground"
      >
        <option value="ALL">All</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {format(option)}
          </option>
        ))}
      </select>
    </label>
  );
}

function AiSection({ issue }: { issue: SonarIssue }) {
  const { analyses, analyzeIssue } = useAnalysis();
  const state = analyses[issue.key];

  if (!state) {
    return (
      <Button size="sm" onClick={() => void analyzeIssue(issue.key)}>
        <Sparkles aria-hidden />
        Suggest a fix with Claude
      </Button>
    );
  }
  if (state.status === 'loading') {
    return (
      <p className="flex items-center gap-2 text-sm text-violet-900" role="status">
        <Loader2 className="size-4 animate-spin" aria-hidden />
        Claude is analyzing this issue…
      </p>
    );
  }
  if (state.status === 'error') {
    return (
      <div className="space-y-2" role="alert">
        <p className="flex items-center gap-2 text-sm text-destructive">
          <CircleAlert className="size-4 shrink-0" aria-hidden />
          {state.message}
        </p>
        <Button variant="outline" size="sm" onClick={() => void analyzeIssue(issue.key)}>
          Try again
        </Button>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <AiAnalysisView analysis={state.data} />
      <CommitSuggestionSection issue={issue} />
      <Button variant="ghost" size="sm" onClick={() => void analyzeIssue(issue.key)}>
        <RefreshCw aria-hidden />
        Regenerate
      </Button>
    </div>
  );
}

function IssueRow({ issue }: { issue: SonarIssue }) {
  const { analyses, selected, toggleSelected, postResults, attachedSuggestions } = useAnalysis();
  const location = issue.line ? `${issue.filePath}:${issue.line}` : issue.filePath;
  const ai = analyses[issue.key];
  const posted = postResults[issue.key];
  return (
    <li className="flex items-start gap-2">
      <input
        type="checkbox"
        className="mt-3 size-4 shrink-0 accent-primary disabled:opacity-40"
        checked={selected.includes(issue.key)}
        disabled={ai?.status !== 'success'}
        onChange={(event) => toggleSelected(issue.key, event.target.checked)}
        aria-label={`Include "${issue.message}" in GitHub comments`}
        title={
          ai?.status === 'success' ? 'Include in GitHub comments' : 'Analyze with Claude first'
        }
      />
      <details
        className={cn(
          'group min-w-0 flex-1 rounded-md border border-l-4 bg-background',
          SEVERITY_ACCENT[issue.severity],
        )}
      >
        <summary className="flex cursor-pointer list-none items-start gap-2 px-3 py-2 [&::-webkit-details-marker]:hidden">
          <ChevronRight
            className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90"
            aria-hidden
          />
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-sm font-medium break-words">{issue.message}</p>
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
              <Badge className={SEVERITY_BADGE[issue.severity]}>{issue.severity}</Badge>
              <Badge variant="outline">{TYPE_LABEL[issue.type]}</Badge>
              <span className="min-w-0 truncate font-mono" title={location}>
                {location}
              </span>
              {ai?.status === 'success' && (
                <Badge className="bg-violet-100 text-violet-800">
                  <Sparkles aria-hidden />
                  Fix suggested
                </Badge>
              )}
              {attachedSuggestions.includes(issue.key) && (
                <Badge variant="outline">One-click fix attached</Badge>
              )}
              {ai?.status === 'loading' && (
                <Badge variant="outline">
                  <Loader2 className="animate-spin" aria-hidden />
                  Analyzing
                </Badge>
              )}
              {posted && posted.status !== 'failed' && (
                <Badge className="bg-emerald-100 text-emerald-800">
                  <CheckCircle2 aria-hidden />
                  {posted.status === 'updated' ? 'Comment updated' : 'Commented'}
                </Badge>
              )}
              {posted?.status === 'failed' && <Badge variant="destructive">Comment failed</Badge>}
            </div>
          </div>
        </summary>
        <div className="space-y-3 border-t p-3 text-sm">
          <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[8rem_1fr]">
            <dt className="text-muted-foreground">Rule</dt>
            <dd className="break-words">
              {issue.ruleName ?? issue.rule}{' '}
              <span className="font-mono text-xs text-muted-foreground">({issue.rule})</span>
            </dd>
            <dt className="text-muted-foreground">Software quality</dt>
            <dd>{issue.softwareQualities.map((q) => q.toLowerCase()).join(', ')}</dd>
            {issue.line && (
              <>
                <dt className="text-muted-foreground">Lines</dt>
                <dd className="tabular-nums">
                  {issue.endLine && issue.endLine !== issue.line
                    ? `${issue.line}–${issue.endLine}`
                    : issue.line}
                </dd>
              </>
            )}
            {issue.effort && (
              <>
                <dt className="text-muted-foreground">Estimated effort</dt>
                <dd>{issue.effort}</dd>
              </>
            )}
          </dl>
          {issue.codeContext ? (
            <CodeContextView
              context={issue.codeContext}
              line={issue.line}
              endLine={issue.endLine}
            />
          ) : (
            <p className="text-xs text-muted-foreground">No source code context available.</p>
          )}
          <AiSection issue={issue} />
          {posted?.status === 'failed' && (
            <p className="text-sm text-destructive" role="alert">
              GitHub comment failed: {posted.error}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {posted?.htmlUrl && (
              <Button asChild variant="outline" size="sm">
                <a href={posted.htmlUrl} target="_blank" rel="noopener noreferrer">
                  View GitHub comment
                  <ExternalLink aria-hidden />
                </a>
              </Button>
            )}
            <Button asChild variant="outline" size="sm">
              <a href={issue.sonarUrl} target="_blank" rel="noopener noreferrer">
                Open in SonarQube
                <ExternalLink aria-hidden />
              </a>
            </Button>
          </div>
        </div>
      </details>
    </li>
  );
}

export function SonarIssuesCard() {
  const { pullRequest, issues, reloadIssues, analyses, analyzeAll } = useAnalysis();
  const pendingCount =
    issues.status === 'success'
      ? issues.data.issues.filter((issue) => {
          const state = analyses[issue.key];
          return !state || state.status === 'error';
        }).length
      : 0;
  const runningCount = Object.values(analyses).filter((state) => state.status === 'loading').length;
  const [severity, setSeverity] = useState<Filter<SonarSeverity>>('ALL');
  const [type, setType] = useState<Filter<SonarIssueType>>('ALL');

  const filtered = useMemo(
    () =>
      issues.status === 'success'
        ? issues.data.issues.filter(
            (issue) =>
              (severity === 'ALL' || issue.severity === severity) &&
              (type === 'ALL' || issue.type === type),
          )
        : [],
    [issues, severity, type],
  );

  if (pullRequest.status !== 'success') return null;

  return (
    <Card aria-busy={issues.status === 'loading'}>
      <CardHeader>
        <CardTitle>SonarQube issues</CardTitle>
        <CardDescription>
          {issues.status === 'success'
            ? `Issues on lines changed by this PR · SonarQube project ${issues.data.projectName ?? issues.data.projectKey}`
            : 'Issues on lines changed by this Pull Request'}
        </CardDescription>
        <CardAction className="flex items-center gap-1">
          {issues.status === 'success' && issues.data.issues.length > 0 && (
            <Button
              size="sm"
              onClick={() => void analyzeAll()}
              disabled={pendingCount === 0 || runningCount > 0}
            >
              {runningCount > 0 ? (
                <Loader2 className="animate-spin" aria-hidden />
              ) : (
                <Sparkles aria-hidden />
              )}
              {runningCount > 0
                ? `Analyzing ${runningCount}…`
                : pendingCount > 0
                  ? `Suggest fixes (${pendingCount})`
                  : 'All analyzed'}
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => void reloadIssues()}
            disabled={issues.status === 'loading'}
            aria-label="Reload SonarQube issues"
          >
            <RefreshCw className={issues.status === 'loading' ? 'animate-spin' : undefined} />
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-4">
        {issues.status === 'loading' && (
          <div className="space-y-2">
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} className="h-14" />
            ))}
          </div>
        )}

        {issues.status === 'error' && (
          <div className="space-y-3" role="alert">
            <p className="flex items-center gap-2 text-sm font-medium text-destructive">
              <CircleAlert className="size-4 shrink-0" aria-hidden />
              Could not load SonarQube issues
            </p>
            <p className="text-sm text-muted-foreground">{issues.message}</p>
            <Button variant="outline" size="sm" onClick={() => void reloadIssues()}>
              Try again
            </Button>
          </div>
        )}

        {issues.status === 'success' && (
          <>
            {issues.data.notes.length > 0 && (
              <div className="flex gap-2 rounded-md border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
                <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
                <ul className="space-y-1">
                  {issues.data.notes.map((note) => (
                    <li key={note}>{note}</li>
                  ))}
                </ul>
              </div>
            )}

            {issues.data.issues.length === 0 ? (
              <EmptyState
                icon={ShieldCheck}
                title="No SonarQube issues found"
                description="SonarQube reports no open issues on the lines changed by this Pull Request."
              />
            ) : (
              <>
                <div className="flex flex-wrap gap-3">
                  <FilterSelect
                    label="Severity"
                    value={severity}
                    options={SONAR_SEVERITIES}
                    format={(s) => s}
                    onChange={setSeverity}
                  />
                  <FilterSelect
                    label="Type"
                    value={type}
                    options={SONAR_ISSUE_TYPES}
                    format={(t) => TYPE_LABEL[t]}
                    onChange={setType}
                  />
                </div>

                {filtered.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No issues match the selected filters.
                  </p>
                ) : (
                  ISSUE_SCOPES.map((group) => {
                    const groupIssues = filtered.filter((issue) => issue.scope === group);
                    if (groupIssues.length === 0) return null;
                    return (
                      <section key={group} aria-labelledby={`scope-${group}`} className="space-y-2">
                        <div>
                          <h3 id={`scope-${group}`} className="text-sm font-semibold">
                            {SCOPE_LABEL[group].title}{' '}
                            <span className="font-normal text-muted-foreground">
                              ({groupIssues.length})
                            </span>
                          </h3>
                          <p className="text-xs text-muted-foreground">
                            {SCOPE_LABEL[group].description}
                          </p>
                        </div>
                        <ul className="space-y-2">
                          {groupIssues.map((issue) => (
                            <IssueRow key={issue.key} issue={issue} />
                          ))}
                        </ul>
                      </section>
                    );
                  })
                )}

                {issues.data.truncated && (
                  <p className="text-xs text-muted-foreground">
                    Results were capped to keep the analysis focused. Open the project in SonarQube
                    to see all issues.
                  </p>
                )}
              </>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
