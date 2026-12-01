'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import type { AuthSessionResponse, AuthUser } from '@/shared';
import { fetchSession, signOut as apiSignOut } from './api';
import { githubToken } from './github-token';
import { prHistory } from './pr-history';

export const SIGN_IN_PATH = '/sign-in';

type AuthState =
  | { status: 'loading' }
  | { status: 'ready'; session: AuthSessionResponse }
  | { status: 'error'; message: string };

interface AuthContextValue {
  state: AuthState;
  user: AuthUser | null;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * Loads the session once and sends signed-out users to the sign-in page. The backend enforces
 * sign-in on every API route; this only keeps the UI from showing pages that cannot load.
 */
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' });
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    const controller = new AbortController();
    fetchSession(controller.signal)
      .then((session) => {
        // Switch the per-user browser storage before the first render that shows this user, so a
        // returning user's saved GitHub token is there immediately (no flash of the token prompt).
        const login = session.user?.login ?? null;
        githubToken.setUser(login);
        prHistory.setUser(login);
        setState({ status: 'ready', session });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setState({
          status: 'error',
          message: error instanceof Error ? error.message : 'Unable to reach the backend.',
        });
      });
    return () => controller.abort();
  }, []);

  const user = state.status === 'ready' ? state.session.user : null;

  useEffect(() => {
    prHistory.setUser(user?.login ?? null);
    githubToken.setUser(user?.login ?? null);
  }, [user]);

  useEffect(() => {
    if (state.status !== 'ready') return;
    if (!user && pathname !== SIGN_IN_PATH) router.replace(SIGN_IN_PATH);
    if (user && pathname === SIGN_IN_PATH) router.replace('/');
  }, [state.status, user, pathname, router]);

  const signOut = useCallback(async () => {
    await apiSignOut();
    prHistory.setUser(null);
    // Full navigation clears all in-memory analysis results of the previous user.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign(SIGN_IN_PATH);
  }, []);

  const value = useMemo(() => ({ state, user, signOut }), [state, user, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>');
  return context;
}
