'use client';

import { useSyncExternalStore } from 'react';

/**
 * The signed-in user's own GitHub token, kept in this browser's localStorage per GitHub login and
 * sent to the backend with each request. The backend verifies it belongs to the signed-in user.
 */
const STORAGE_PREFIX = 'ai-sonar:github-token:';

let storageKey: string | null = null;
let cache: string | null | undefined;
const listeners = new Set<() => void>();

function read(): string | null {
  if (cache !== undefined) return cache;
  if (!storageKey) return null;
  try {
    cache = window.localStorage.getItem(storageKey) || null;
  } catch {
    cache = null;
  }
  return cache;
}

function notify() {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === storageKey) {
      cache = undefined;
      listener();
    }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

export const githubToken = {
  /** Switches to the signed-in user's token (`null` when signed out). */
  setUser(login: string | null) {
    const next = login ? STORAGE_PREFIX + login.toLowerCase() : null;
    if (next === storageKey) return;
    storageKey = next;
    cache = undefined;
    notify();
  },
  get: read,
  set(token: string) {
    if (!storageKey) return;
    cache = token;
    try {
      window.localStorage.setItem(storageKey, token);
    } catch {
      // Storage disabled: the token still works until the page is reloaded.
    }
    notify();
  },
  clear() {
    if (!storageKey) return;
    cache = null;
    try {
      window.localStorage.removeItem(storageKey);
    } catch {
      // Ignore: nothing stored.
    }
    notify();
  },
};

export function useGithubToken(): string | null {
  return useSyncExternalStore(subscribe, read, () => null);
}

/** `ghp_1234…abcd`: enough to recognize the token without revealing it. */
export function maskToken(token: string): string {
  return token.length <= 12 ? '••••' : `${token.slice(0, 8)}…${token.slice(-4)}`;
}
