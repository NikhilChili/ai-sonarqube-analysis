'use client';

import { useState } from 'react';
import { CircleCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { maskToken, githubToken, useGithubToken } from '@/lib/github-token';
import { GithubTokenForm } from './github-token-form';

/** Settings: shows the saved GitHub token (masked) with options to replace or remove it. */
export function GithubTokenCard() {
  const token = useGithubToken();
  const [replacing, setReplacing] = useState(false);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Your GitHub token</CardTitle>
        <CardDescription>
          Used to read Pull Requests and post review comments as you. Only repositories this token
          can access are available.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {token && !replacing ? (
          <>
            <p className="flex items-center gap-2 text-sm">
              <CircleCheck className="size-4 text-emerald-700" aria-hidden />
              Saved in this browser:{' '}
              <code className="rounded bg-muted px-1.5 py-0.5">{maskToken(token)}</code>
            </p>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => setReplacing(true)}>
                Replace token
              </Button>
              <Button variant="destructive" size="sm" onClick={() => githubToken.clear()}>
                Remove token
              </Button>
            </div>
          </>
        ) : (
          <GithubTokenForm onSaved={() => setReplacing(false)} />
        )}
      </CardContent>
    </Card>
  );
}
