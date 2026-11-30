'use client';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { GithubTokenForm } from './github-token-form';
import { UserMenu } from './user-menu';

/** Shown after sign-in until the user has saved a GitHub token in this browser. */
export function GithubTokenPrompt() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-lg">
        <CardHeader>
          <CardTitle className="text-lg">Connect your GitHub token</CardTitle>
          <CardDescription>
            The app reads Pull Requests and posts review comments with your own GitHub token, so you
            only see repositories you have access to.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <GithubTokenForm />
          <UserMenu className="border-t pt-4" />
        </CardContent>
      </Card>
    </div>
  );
}
