'use client';

import { useState } from 'react';
import { CircleAlert, ExternalLink, KeyRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { verifyGithubToken } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { githubToken } from '@/lib/github-token';

/** Days until a new token expires. GitHub accepts 1–366 (an org policy may enforce less). */
export const TOKEN_EXPIRY_DAYS = 90;

/**
 * GitHub's "new fine-grained token" page with everything this app needs pre-filled:
 * https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens#pre-filling-fine-grained-personal-access-token-details-using-url-parameters
 * Metadata (read) is always added by GitHub; the user only picks the repositories.
 */
export function newTokenUrl(resourceOwner?: string | null): string {
  const url = new URL('https://github.com/settings/personal-access-tokens/new');
  url.searchParams.set('name', 'SonarQube AI Issue Analysis');
  url.searchParams.set(
    'description',
    'Read pull requests and post reviewed SonarQube fix suggestions as PR comments.',
  );
  if (resourceOwner) url.searchParams.set('target_name', resourceOwner);
  url.searchParams.set('expires_in', String(TOKEN_EXPIRY_DAYS));
  url.searchParams.set('contents', 'read');
  url.searchParams.set('pull_requests', 'write');
  return url.toString();
}

/** Asks for the user's GitHub token, verifies it belongs to them, then saves it in this browser. */
export function GithubTokenForm({ onSaved }: { onSaved?: () => void }) {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { state } = useAuth();
  const org = state.status === 'ready' ? state.session.allowedOrg : null;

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
            href={newTokenUrl(org)}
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
          The name, {TOKEN_EXPIRY_DAYS}-day expiry
          {org ? (
            <>
              , resource owner (<strong>{org}</strong>)
            </>
          ) : null}{' '}
          and permissions (Pull requests – Read and write, Contents – Read-only) are pre-filled.
          {org ? null : ' Choose the organization that owns the repositories as resource owner.'}
        </li>
        <li>
          Under <strong>Repository access</strong>, select the repositories you want to analyze,
          then generate the token.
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
