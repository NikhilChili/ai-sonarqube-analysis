'use client';

import { useRef, useState } from 'react';
import { CheckCircle2, CircleAlert, ExternalLink, Loader2, Send, X } from 'lucide-react';
import type { PostCommentsResponse, PreviewCommentsResponse } from '@ai-sonar/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { postComments, previewComments } from '@/lib/api';
import { useAnalysis } from '@/lib/analysis-context';

type Step =
  | { name: 'preview'; status: 'loading' }
  | { name: 'preview'; status: 'ready'; data: PreviewCommentsResponse }
  | { name: 'posting' }
  | { name: 'done'; data: PostCommentsResponse }
  | { name: 'error'; message: string };

/**
 * Publishes the reviewed analyses to the PR, after an explicit confirmation that shows exactly
 * what will be posted where. Never approves or merges the PR.
 */
export function PostCommentsButton() {
  const { pullRequest, analyses, selected, attachedSuggestions, suggestions, recordPostResults } =
    useAnalysis();
  const dialog = useRef<HTMLDialogElement>(null);
  const [step, setStep] = useState<Step | null>(null);

  const ready = selected.filter((key) => analyses[key]?.status === 'success');
  // Only suggestions the user prepared and kept attached are sent.
  const withSuggestion = ready.filter(
    (key) => attachedSuggestions.includes(key) && suggestions[key]?.status === 'success',
  );
  const url = pullRequest.status === 'success' ? pullRequest.data.pullRequest.htmlUrl : null;
  const pr = pullRequest.status === 'success' ? pullRequest.data.pullRequest : null;

  async function open() {
    if (!url) return;
    dialog.current?.showModal();
    setStep({ name: 'preview', status: 'loading' });
    try {
      setStep({
        name: 'preview',
        status: 'ready',
        data: await previewComments(url, ready, withSuggestion),
      });
    } catch (error) {
      setStep({
        name: 'error',
        message: error instanceof Error ? error.message : 'Preview failed.',
      });
    }
  }

  async function confirm(issueKeys: string[]) {
    if (!url) return;
    setStep({ name: 'posting' });
    try {
      const data = await postComments(
        url,
        issueKeys,
        withSuggestion.filter((key) => issueKeys.includes(key)),
      );
      recordPostResults(data.results);
      setStep({ name: 'done', data });
    } catch (error) {
      setStep({
        name: 'error',
        message: error instanceof Error ? error.message : 'Posting failed.',
      });
    }
  }

  const close = () => {
    if (step?.name === 'posting') return;
    dialog.current?.close();
    setStep(null);
  };

  return (
    <>
      <Button onClick={() => void open()} disabled={!url || ready.length === 0}>
        <Send aria-hidden />
        Post Comments to GitHub{ready.length > 0 ? ` (${ready.length})` : ''}
      </Button>

      <dialog
        ref={dialog}
        onCancel={(event) => {
          event.preventDefault();
          close();
        }}
        aria-labelledby="post-comments-title"
        className="m-auto w-[min(36rem,calc(100vw-2rem))] rounded-xl border bg-background p-0 text-foreground shadow-xl backdrop:bg-black/40"
      >
        <div className="flex items-start justify-between gap-4 border-b p-4">
          <div>
            <h2 id="post-comments-title" className="font-semibold">
              Post comments to GitHub
            </h2>
            {pr && (
              <p className="text-sm text-muted-foreground">
                {pr.owner}/{pr.repo} #{pr.number} · {pr.title}
              </p>
            )}
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={close}
            aria-label="Close"
            disabled={step?.name === 'posting'}
          >
            <X />
          </Button>
        </div>

        <div className="max-h-[60vh] space-y-3 overflow-y-auto p-4 text-sm">
          {step?.name === 'preview' && step.status === 'loading' && (
            <p className="flex items-center gap-2 text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden />
              Checking the Pull Request…
            </p>
          )}

          {step?.name === 'preview' && step.status === 'ready' && (
            <>
              <p>
                This will publish <strong>{step.data.plans.length}</strong> comment
                {step.data.plans.length === 1 ? '' : 's'} on GitHub, visible to everyone with access
                to the repository. The PR is not approved or merged.
              </p>
              <ul className="divide-y rounded-md border">
                {step.data.plans.map((plan) => (
                  <li
                    key={plan.issueKey}
                    className="flex items-center justify-between gap-2 px-3 py-2"
                  >
                    <span className="min-w-0 truncate font-mono text-xs">
                      {plan.filePath}
                      {plan.lineNumber ? `:${plan.lineNumber}` : ''}
                    </span>
                    <span className="flex shrink-0 gap-1">
                      <Badge variant="outline">
                        {plan.placement === 'inline' ? 'Inline on diff' : 'General comment'}
                      </Badge>
                      {plan.action === 'update' && (
                        <Badge variant="secondary">Updates existing</Badge>
                      )}
                      {plan.withSuggestion && (
                        <Badge className="bg-emerald-100 text-emerald-800">One-click fix</Badge>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
              {step.data.plans.some((plan) => plan.note) && (
                <ul className="space-y-1 text-xs text-muted-foreground">
                  {step.data.plans
                    .filter((plan) => plan.note)
                    .map((plan) => (
                      <li key={plan.issueKey}>
                        {plan.filePath}
                        {plan.lineNumber ? `:${plan.lineNumber}` : ''}: {plan.note}
                      </li>
                    ))}
                </ul>
              )}
              {step.data.missing.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  {step.data.missing.length} selected analysis
                  {step.data.missing.length === 1 ? ' has' : 'es have'} expired on the server and
                  will be skipped – regenerate {step.data.missing.length === 1 ? 'it' : 'them'} to
                  include.
                </p>
              )}
            </>
          )}

          {step?.name === 'posting' && (
            <p className="flex items-center gap-2 text-muted-foreground" role="status">
              <Loader2 className="size-4 animate-spin" aria-hidden />
              Posting comments…
            </p>
          )}

          {step?.name === 'done' && (
            <ul className="space-y-2">
              {step.data.results.map((result) => (
                <li key={result.issueKey} className="flex items-start gap-2">
                  {result.status === 'failed' ? (
                    <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
                  ) : (
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden />
                  )}
                  <span className="min-w-0 flex-1">
                    {result.status === 'failed'
                      ? `Failed: ${result.error}`
                      : `${result.status === 'updated' ? 'Updated' : 'Posted'} ${
                          result.placement === 'inline' ? 'inline comment' : 'general comment'
                        }${result.withSuggestion ? ' with one-click fix' : ''}${result.note ? ` – ${result.note}` : ''}`}
                    {result.htmlUrl && (
                      <a
                        href={result.htmlUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ml-2 inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline"
                      >
                        View <ExternalLink className="size-3" aria-hidden />
                      </a>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}

          {step?.name === 'error' && (
            <p className="flex items-start gap-2 text-destructive" role="alert">
              <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              {step.message}
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t p-4">
          {step?.name === 'preview' && step.status === 'ready' ? (
            <>
              <Button variant="outline" onClick={close}>
                Cancel
              </Button>
              <Button
                onClick={() => void confirm(step.data.plans.map((plan) => plan.issueKey))}
                disabled={step.data.plans.length === 0}
              >
                <Send aria-hidden />
                Post {step.data.plans.length} comment{step.data.plans.length === 1 ? '' : 's'}
              </Button>
            </>
          ) : (
            <Button variant="outline" onClick={close} disabled={step?.name === 'posting'}>
              Close
            </Button>
          )}
        </div>
      </dialog>
    </>
  );
}
