import type { Metadata } from 'next';
import { SignInCard } from '@/components/sign-in-card';

export const metadata: Metadata = { title: 'Sign in' };

export default function SignInPage() {
  return (
    <div className="relative isolate flex min-h-dvh items-center justify-center overflow-hidden bg-background p-4">
      {/* Faint grid that fades out towards the edges */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 [background-image:linear-gradient(to_right,var(--border)_1px,transparent_1px),linear-gradient(to_bottom,var(--border)_1px,transparent_1px)] [background-size:44px_44px] [mask-image:radial-gradient(ellipse_at_center,black_20%,transparent_70%)]"
      />
      {/* Colour glows */}
      <div
        aria-hidden
        className="pointer-events-none absolute -top-48 left-1/2 -z-10 size-[40rem] -translate-x-1/2 rounded-full bg-violet-500/20 blur-3xl dark:bg-violet-500/15"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -right-40 -bottom-48 -z-10 size-[32rem] rounded-full bg-sky-400/20 blur-3xl dark:bg-sky-500/10"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-40 -left-40 -z-10 size-[28rem] rounded-full bg-fuchsia-400/15 blur-3xl dark:bg-fuchsia-500/10"
      />

      <SignInCard />
    </div>
  );
}
