'use client';

import { useState } from 'react';
import { CircleAlert, ExternalLink, KeyRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { verifyGithubToken } from '@/lib/api';
import { githubToken } from '@/lib/github-token';

/** Pre-filled "new fine-grained token" page on GitHub. */
const NEW_TOKEN_URL =
  'https://github.com/settings/personal-access-tokens/new?name=SonarQube+AI+Issue+Fixer&description=Read+PRs+and+post+review+comments&pull_requests=write&contents=read';

/** Asks for the user's GitHub token, verifies it belongs to them, then saves it in this browser. */
export function GithubTokenForm({ onSaved }: { onSaved?: () => void }) {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const token = value.trim();
    if (!token) return;
    setSaving(true);
    setError(null);
    try {
      await verifyGithubToken(token);
      githubToken.set(token);
      setValue('');
      onSaved?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not verify the token.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-4">
      <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
        <li>
          <a
            href={NEW_TOKEN_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-medium text-primary underline-offset-4 hover:underline"
          >
            Create a fine-grained token on GitHub
            <ExternalLink className="size-3" aria-hidden />
          </a>
          .
        </li>
        <li>
          <strong>Resource owner:</strong> the organization that owns the repositories (e.g.
          1F-P2P). Select the repositories you want to analyze.
        </li>
        <li>
          <strong>Permissions:</strong> Pull requests – Read and write, Contents – Read-only
          (Metadata – Read-only is added automatically).
        </li>
        <li>Paste the token below.</li>
      </ol>

      <div className="space-y-2">
        <label htmlFor="github-token" className="text-sm font-medium">
          GitHub token
        </label>
        <Input
          id="github-token"
          type="password"
          autoComplete="off"
          spellCheck={false}
          placeholder="github_pat_…"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby="github-token-help"
        />
        <p id="github-token-help" className="text-xs text-muted-foreground">
          Stored only in this browser and sent to this app&apos;s backend with each request. It is
          checked to belong to your GitHub account.
        </p>
      </div>

      {error && (
        <p role="alert" className="flex gap-2 text-sm text-destructive">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {error}
        </p>
      )}

      <Button type="submit" disabled={saving || !value.trim()}>
        <KeyRound aria-hidden />
        {saving ? 'Verifying…' : 'Save token'}
      </Button>
    </form>
  );
}
