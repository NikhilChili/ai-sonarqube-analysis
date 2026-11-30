'use client';

import { usePathname } from 'next/navigation';
import { Skeleton } from '@/components/ui/skeleton';
import { SIGN_IN_PATH, useAuth } from '@/lib/auth-context';
import { useGithubToken } from '@/lib/github-token';
import { AppShell } from './app-shell';
import { GithubTokenPrompt } from './github-token-prompt';

/**
 * Shows the sign-in page on its own, then asks signed-in users for their GitHub token, and only
 * then the app.
 */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const { state, user } = useAuth();
  const pathname = usePathname();
  const token = useGithubToken();

  if (pathname === SIGN_IN_PATH) return children;
  if (user && !token) return <GithubTokenPrompt />;
  if (user) return <AppShell>{children}</AppShell>;

  // Loading, or signed out and about to be redirected to the sign-in page.
  return (
    <div className="flex min-h-dvh items-center justify-center p-4" aria-busy="true">
      {state.status === 'error' ? (
        <p className="max-w-sm text-center text-sm text-destructive">
          {state.message} Make sure the API is running with <code>npm run dev:api</code>.
        </p>
      ) : (
        <Skeleton className="h-8 w-48" />
      )}
    </div>
  );
}
