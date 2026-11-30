'use client';

import { useState } from 'react';
import { LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/auth-context';
import { cn } from '@/lib/utils';

/** Signed-in GitHub user with a sign-out button. */
export function UserMenu({ className }: { className?: string }) {
  const { user, signOut } = useAuth();
  const [signingOut, setSigningOut] = useState(false);
  if (!user) return null;

  return (
    <div className={cn('flex items-center gap-2', className)}>
      {user.avatarUrl ? (
        // Plain <img>: a tiny remote avatar does not need next/image optimization.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`${user.avatarUrl}${user.avatarUrl.includes('?') ? '&' : '?'}s=64`}
          alt=""
          className="size-8 shrink-0 rounded-full border"
        />
      ) : (
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium uppercase">
          {user.login.slice(0, 2)}
        </span>
      )}
      <div className="min-w-0 flex-1 leading-tight">
        <p className="truncate text-sm font-medium">{user.name ?? user.login}</p>
        <p className="truncate text-xs text-muted-foreground">{user.email ?? `@${user.login}`}</p>
      </div>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Sign out"
        title="Sign out"
        disabled={signingOut}
        onClick={() => {
          setSigningOut(true);
          void signOut();
        }}
      >
        <LogOut />
      </Button>
    </div>
  );
}
