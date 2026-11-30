'use client';

import { useSyncExternalStore } from 'react';
import type { PullRequestState } from '@ai-sonar/shared';

/**
 * Recently analyzed Pull Requests, kept in this browser's localStorage only (never sent to the
 * backend). Stores display metadata – no code, diffs or issue details.
 */
export interface PrHistoryEntry {
  /** `owner/repo#number`, lower-cased. */
  key: string;
  url: string;
  owner: string;
  repo: string;
  number: number;
  title: string;
  state: PullRequestState;
  analyzedAt: string;
  /** Issues on changed lines; `null` until SonarQube results arrive (or if they failed). */
  issueCount: number | null;
}

const STORAGE_PREFIX = 'ai-sonar:pr-history:v2:';
/** History is kept per GitHub user, so people sharing a browser do not see each other's PRs. */
let storageKey: string | null = null;
const MAX_ENTRIES = 50;
const EMPTY: PrHistoryEntry[] = [];
const STATES = new Set<PullRequestState>(['open', 'closed', 'merged']);

let cache: PrHistoryEntry[] | null = null;
const listeners = new Set<() => void>();

export const historyKey = (owner: string, repo: string, number: number) =>
  `${owner}/${repo}#${number}`.toLowerCase();

/** Drops anything malformed – localStorage content is not trusted. */
function sanitize(value: unknown): PrHistoryEntry[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is PrHistoryEntry => {
      const e = item as Partial<PrHistoryEntry> | null;
      return (
        typeof e?.key === 'string' &&
        typeof e.url === 'string' &&
        e.url.startsWith('https://github.com/') &&
        typeof e.owner === 'string' &&
        typeof e.repo === 'string' &&
        Number.isInteger(e.number) &&
        typeof e.title === 'string' &&
        STATES.has(e.state as PullRequestState) &&
        typeof e.analyzedAt === 'string' &&
        (e.issueCount === null || Number.isInteger(e.issueCount))
      );
    })
    .slice(0, MAX_ENTRIES);
}

function read(): PrHistoryEntry[] {
  if (cache) return cache;
  if (!storageKey) return EMPTY;
  try {
    const raw = window.localStorage.getItem(storageKey);
    cache = raw ? sanitize(JSON.parse(raw)) : EMPTY;
  } catch {
    cache = EMPTY;
  }
  return cache;
}

function write(entries: PrHistoryEntry[]) {
  if (!storageKey) return;
  cache = entries.slice(0, MAX_ENTRIES);
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(cache));
  } catch {
    // Storage full or disabled: history still works for this session.
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Keep multiple tabs in sync.
  const onStorage = (event: StorageEvent) => {
    if (event.key === storageKey) {
      cache = null;
      listener();
    }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

export const prHistory = {
  /** Switches to the signed-in user's history (`null` when signed out). */
  setUser(login: string | null) {
    const next = login ? STORAGE_PREFIX + login.toLowerCase() : null;
    if (next === storageKey) return;
    storageKey = next;
    cache = null;
    listeners.forEach((listener) => listener());
  },
  /** Adds or refreshes an entry and moves it to the top. */
  record(entry: Omit<PrHistoryEntry, 'analyzedAt' | 'issueCount'>) {
    const previous = read().find((e) => e.key === entry.key);
    write([
      { ...entry, analyzedAt: new Date().toISOString(), issueCount: previous?.issueCount ?? null },
      ...read().filter((e) => e.key !== entry.key),
    ]);
  },
  setIssueCount(key: string, issueCount: number) {
    write(read().map((e) => (e.key === key ? { ...e, issueCount } : e)));
  },
  clear() {
    write([]);
  },
};

export function usePrHistory(): PrHistoryEntry[] {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}
