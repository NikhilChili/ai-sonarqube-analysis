'use client';

import { CircleAlert, GitCommitHorizontal, Loader2, Trash2 } from 'lucide-react';
import type { CommitSuggestion, SonarIssue } from '@ai-sonar/shared';
import { Button } from '@/components/ui/button';
import { useAnalysis } from '@/lib/analysis-context';

function SuggestionDiff({ suggestion }: { suggestion: CommitSuggestion }) {
  const added = suggestion.replacement === '' ? [] : suggestion.replacement.split('\n');
  return (
    <pre className="max-h-72 overflow-auto rounded-md border bg-background py-2 font-mono text-xs leading-5">
      <code>
        {suggestion.originalLines.map((line, index) => (
          <span
            key={`-${index}`}
            className="block min-w-max bg-red-50 px-3 whitespace-pre text-red-900"
          >
            <span className="mr-3 inline-block w-10 text-right text-red-700/70 select-none">
              {suggestion.startLine + index}
            </span>
            -{line}
          </span>
        ))}
        {added.map((line, index) => (
          <span
            key={`+${index}`}
            className="block min-w-max bg-emerald-50 px-3 whitespace-pre text-emerald-900"
          >
            <span className="mr-3 inline-block w-10 select-none" />+{line}
          </span>
        ))}
        {added.length === 0 && (
          <span className="block px-3 text-muted-foreground italic">(the lines are deleted)</span>
        )}
      </code>
    </pre>
  );
}

/**
 * Optional: turns the analysis into a GitHub "suggested change" with a Commit suggestion button.
 * Nothing is prepared or attached unless the user clicks; applying it on GitHub is the reviewer's
 * decision.
 */
export function CommitSuggestionSection({ issue }: { issue: SonarIssue }) {
  const { suggestions, attachedSuggestions, prepareSuggestion, setSuggestionAttached } =
    useAnalysis();
  if (issue.line === null) return null;

  const state = suggestions[issue.key];
  const attached = attachedSuggestions.includes(issue.key);
  const lines =
    issue.endLine && issue.endLine !== issue.line
      ? `lines ${issue.line}–${issue.endLine}`
      : `line ${issue.line}`;

  return (
    <div className="space-y-2 rounded-md border border-dashed p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="flex items-center gap-1.5 text-sm font-medium">
            <GitCommitHorizontal className="size-4" aria-hidden />
            One-click fix on GitHub{' '}
            <span className="font-normal text-muted-foreground">(optional)</span>
          </p>
          <p className="text-xs text-muted-foreground">
            Adds a GitHub suggested change for {lines} so a reviewer can apply it with “Commit
            suggestion”.
          </p>
        </div>
        {(!state || state.status === 'error') && (
          <Button variant="outline" size="sm" onClick={() => void prepareSuggestion(issue.key)}>
            Prepare one-click suggestion
          </Button>
        )}
      </div>

      {state?.status === 'loading' && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          Checking the PR and preparing an exact replacement…
        </p>
      )}

      {state?.status === 'error' && (
        <p className="flex items-start gap-2 text-sm text-muted-foreground" role="alert">
          <CircleAlert className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden />
          {state.message}
        </p>
      )}

      {state?.status === 'success' && (
        <>
          <SuggestionDiff suggestion={state.data} />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                checked={attached}
                onChange={(event) => setSuggestionAttached(issue.key, event.target.checked)}
              />
              Attach to the GitHub comment
            </label>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setSuggestionAttached(issue.key, false, true)}
              aria-label="Discard the one-click suggestion"
            >
              <Trash2 aria-hidden />
              Discard
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
