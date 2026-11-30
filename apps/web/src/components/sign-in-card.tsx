'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { CircleAlert, ShieldCheck } from 'lucide-react';
import { AUTH_ERRORS, type AuthError, type AuthSessionResponse } from '@ai-sonar/shared';
import { GithubMark } from '@/components/github-mark';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { useAuth } from '@/lib/auth-context';

function errorText(error: AuthError, session: AuthSessionResponse | null): string {
  const org = session?.allowedOrg ?? 'the organization';
  const domain = session?.allowedEmailDomain;
  switch (error) {
    case 'not_configured':
      return 'GitHub sign-in is not available yet. Ask your administrator to finish setting it up.';
    case 'state':
      return 'The sign-in link expired or was opened in another browser. Please try again.';
    case 'denied':
      return 'You cancelled the GitHub authorization.';
    case 'exchange':
      return 'GitHub did not accept the sign-in. Check the OAuth App client ID, secret and callback URL.';
    case 'not_member':
      return `Your GitHub account is not an active member of ${org}.`;
    case 'org_restricted':
      return `${org} has not approved this app yet. An organization owner must grant it access (GitHub → Organization settings → Third-party access).`;
    case 'email_domain':
      return `Your GitHub account needs a verified email address ending in @${domain ?? 'your company domain'}. Add and verify it under GitHub → Settings → Emails, then try again.`;
    default:
      return 'Sign-in failed. Please try again.';
  }
}

function SignInError({ session }: { session: AuthSessionResponse | null }) {
  const param = useSearchParams().get('error');
  const error = AUTH_ERRORS.find((code) => code === param);
  if (!error) return null;
  return (
    <p
      role="alert"
      className="flex gap-2 rounded-md bg-destructive/10 p-3 text-sm text-destructive"
    >
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      {errorText(error, session)}
    </p>
  );
}

function Requirements({ session }: { session: AuthSessionResponse }) {
  const rules = [
    session.allowedOrg && (
      <>
        a member of the <strong>{session.allowedOrg}</strong> GitHub organization
      </>
    ),
    session.allowedEmailDomain && (
      <>
        have a verified <strong>@{session.allowedEmailDomain}</strong> email on GitHub
      </>
    ),
  ].filter(Boolean);
  if (!rules.length) return null;
  return (
    <div className="text-sm text-muted-foreground">
      To sign in you must be:
      <ul className="mt-1 list-disc space-y-0.5 pl-5">
        {rules.map((rule, i) => (
          <li key={i}>{rule}</li>
        ))}
      </ul>
    </div>
  );
}

export function SignInCard() {
  const { state } = useAuth();
  const session = state.status === 'ready' ? state.session : null;

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <span className="mb-2 flex size-10 items-center justify-center rounded-md bg-primary text-primary-foreground">
          <ShieldCheck className="size-5" aria-hidden />
        </span>
        <CardTitle className="text-lg">Sign in to SonarQube AI Issue Analysis</CardTitle>
        <CardDescription>
          Sign in with your GitHub account. You&apos;ll then add your GitHub token to access your
          repositories.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Suspense>
          <SignInError session={session} />
        </Suspense>

        {session && <Requirements session={session} />}
      </CardContent>
      <CardFooter>
        {/* Always available. A setup problem is only reported if signing in actually fails. */}
        <Button asChild size="lg" className="w-full">
          {/* A full navigation (not fetch): the backend redirects to GitHub. */}
          <a href="/api/auth/github/login">
            <GithubMark />
            Sign in with GitHub
          </a>
        </Button>
      </CardFooter>
    </Card>
  );
}
