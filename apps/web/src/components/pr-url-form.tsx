'use client';

import { useState } from 'react';
import { GitPullRequest, Loader2 } from 'lucide-react';
import { parsePullRequestUrl } from '@ai-sonar/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAnalysis } from '@/lib/analysis-context';

export function PrUrlForm() {
  const { pullRequest, loadPullRequest } = useAnalysis();
  const contextUrl = pullRequest.status === 'idle' ? '' : pullRequest.url;
  const [value, setValue] = useState(contextUrl);
  const [syncedUrl, setSyncedUrl] = useState(contextUrl);
  // Show the URL of a PR loaded elsewhere (e.g. from history) without overwriting typing otherwise.
  if (contextUrl !== syncedUrl) {
    setSyncedUrl(contextUrl);
    setValue(contextUrl);
  }
  const [validationError, setValidationError] = useState<string | null>(null);
  const loading = pullRequest.status === 'loading';

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Instant client-side feedback; the backend re-validates authoritatively.
    const result = parsePullRequestUrl(value);
    if (!result.ok) {
      setValidationError(result.error);
      return;
    }
    setValidationError(null);
    void loadPullRequest(value.trim());
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-2">
      <div className="flex flex-col gap-2 sm:flex-row">
        <label htmlFor="pr-url" className="sr-only">
          GitHub Pull Request URL
        </label>
        <Input
          id="pr-url"
          name="prUrl"
          type="url"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          placeholder="https://github.com/owner/repo/pull/123"
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            if (validationError) setValidationError(null);
          }}
          aria-invalid={validationError ? true : undefined}
          aria-describedby={validationError ? 'pr-url-error' : undefined}
          className="bg-background"
        />
        <Button type="submit" disabled={loading}>
          {loading ? (
            <Loader2 className="animate-spin" aria-hidden />
          ) : (
            <GitPullRequest aria-hidden />
          )}
          {loading ? 'Fetching…' : 'Analyze'}
        </Button>
      </div>
      {validationError && (
        <p id="pr-url-error" role="alert" className="text-sm text-destructive">
          {validationError}
        </p>
      )}
    </form>
  );
}
