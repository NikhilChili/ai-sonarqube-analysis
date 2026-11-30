import type { Metadata } from 'next';
import { SignInCard } from '@/components/sign-in-card';

export const metadata: Metadata = { title: 'Sign in' };

export default function SignInPage() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-muted/40 p-4">
      <SignInCard />
    </div>
  );
}
