'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import {
  ArrowRight,
  CircleAlert,
  Lock,
  MessageSquareCode,
  ScanSearch,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { AUTH_ERRORS, type AuthError, type AuthSessionResponse } from '@/shared';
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

const STEPS = [
  { icon: ScanSearch, text: 'Pull the SonarQube issues on any pull request' },
  { icon: Sparkles, text: 'Claude explains each issue and suggests a fix' },
  { icon: MessageSquareCode, text: 'You review, then post it as PR comments' },
];

function SignInError({ session }: { session: AuthSessionResponse | null }) {
  const param = useSearchParams().get('error');
  const error = AUTH_ERRORS.find((code) => code === param);
  if (!error) return null;
  return (
    <p
      role="alert"
      className="flex gap-2.5 rounded-lg border border-destructive/20 bg-destructive/10 p-3 text-sm text-destructive animate-in fade-in-0 slide-in-from-top-1 duration-300"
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
        a member of the <strong className="text-foreground">{session.allowedOrg}</strong> GitHub
        organization
      </>
    ),
    session.allowedEmailDomain && (
      <>
        have a verified <strong className="text-foreground">@{session.allowedEmailDomain}</strong>{' '}
        email on GitHub
      </>
    ),
  ].filter(Boolean);
  if (!rules.length) return null;
  return (
    <div className="flex gap-3 rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">
      <Lock className="mt-0.5 size-4 shrink-0 text-violet-500" aria-hidden />
      <div>
        To sign in you must be:
        <ul className="mt-1 list-disc space-y-0.5 pl-4">
          {rules.map((rule, i) => (
            <li key={i}>{rule}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function SignInCard() {
  const { state } = useAuth();
  const session = state.status === 'ready' ? state.session : null;

  return (
    <div className="group relative w-full max-w-md animate-in fade-in-0 zoom-in-95 slide-in-from-bottom-4 duration-700 motion-reduce:animate-none">
      {/* Soft gradient glow behind the card */}
      <div
        aria-hidden
        className="absolute -inset-1 rounded-3xl bg-linear-to-br from-indigo-500/40 via-violet-500/25 to-sky-400/40 opacity-60 blur-2xl transition-opacity duration-700 group-hover:opacity-90"
      />

      <Card className="relative rounded-2xl bg-card/80 shadow-2xl shadow-violet-500/10 ring-foreground/10 backdrop-blur-xl [--card-spacing:--spacing(6)]">
        {/* Hairline highlight along the top edge */}
        <div
          aria-hidden
          className="absolute inset-x-8 top-0 h-px bg-linear-to-r from-transparent via-violet-500/60 to-transparent"
        />

        <CardHeader className="justify-items-center gap-2 text-center">
          <span className="relative mb-3 flex size-14 items-center justify-center rounded-2xl bg-linear-to-br from-indigo-500 via-violet-500 to-fuchsia-500 text-white shadow-lg shadow-violet-500/30 ring-1 ring-white/20">
            <ShieldCheck className="size-7" aria-hidden />
            <span className="absolute -top-1.5 -right-1.5 flex size-6 items-center justify-center rounded-full bg-card shadow-sm ring-1 ring-foreground/10">
              <Sparkles className="size-3.5 text-violet-500" aria-hidden />
            </span>
          </span>
          <CardTitle className="text-2xl font-semibold tracking-tight">
            Welcome to{' '}
            <span className="bg-linear-to-r from-indigo-500 via-violet-500 to-fuchsia-500 bg-clip-text text-transparent">
              AI SonarQube Analysis
            </span>
          </CardTitle>
          <CardDescription className="max-w-xs text-balance">
            Sign in with your GitHub account. You&apos;ll then add your GitHub token to access your
            repositories.
          </CardDescription>
        </CardHeader>

        <CardContent className="flex flex-col gap-4">
          <ol className="space-y-2.5">
            {STEPS.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-3 text-sm">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-grey-500/10 text-grey-600 ring-1 ring-grey-500/20 dark:text-violet-300">
                  <Icon className="size-4" aria-hidden />
                </span>
                <span className="text-muted-foreground">{text}</span>
              </li>
            ))}
          </ol>

          <Suspense>
            <SignInError session={session} />
          </Suspense>

          {session && <Requirements session={session} />}
        </CardContent>

        <CardFooter className="flex-col gap-3 bg-muted/30">
          {/* Always available. A setup problem is only reported if signing in actually fails. */}
          <Button
            asChild
            size="lg"
            className="group/btn relative h-11 w-full overflow-hidden text-sm shadow-md transition-shadow hover:shadow-lg hover:shadow-violet-500/20"
          >
            {/* A full navigation (not fetch): the backend redirects to GitHub. */}
            <a href="/api/auth/github/login">
              {/* Light sweep on hover */}
              <span
                aria-hidden
                className="absolute inset-y-0 -left-1/2 w-1/2 -skew-x-12 bg-linear-to-r from-transparent via-white/25 to-transparent transition-transform duration-700 group-hover/btn:translate-x-[300%] motion-reduce:hidden"
              />
              <GithubMark />
              Sign in with GitHub
              <ArrowRight
                className="transition-transform group-hover/btn:translate-x-0.5"
                aria-hidden
              />
            </a>
          </Button>
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <ShieldCheck className="size-3.5" aria-hidden />
            Never approves or merges a pull request
          </p>
        </CardFooter>
      </Card>
    </div>
  );
}
