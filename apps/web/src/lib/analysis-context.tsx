'use client';

import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import type {
  CommitSuggestion,
  IssueAnalysis,
  PostCommentResult,
  PullRequestIssuesResponse,
  PullRequestResponse,
} from '@ai-sonar/shared';
import {
  fetchCommitSuggestion,
  fetchIssueAnalysis,
  fetchPullRequest,
  fetchPullRequestIssues,
} from './api';
import { historyKey, prHistory } from './pr-history';

export type PullRequestState =
  | { status: 'idle' }
  | { status: 'loading'; url: string }
  | { status: 'success'; url: string; data: PullRequestResponse }
  | { status: 'error'; url: string; message: string };

export type IssuesState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; data: PullRequestIssuesResponse }
  | { status: 'error'; message: string };

export type SuggestionState =
  | { status: 'loading' }
  | { status: 'success'; data: CommitSuggestion }
  | { status: 'error'; message: string };

export type AiAnalysisState =
  | { status: 'loading' }
  | { status: 'success'; data: IssueAnalysis }
  | { status: 'error'; message: string };

interface AnalysisContextValue {
  pullRequest: PullRequestState;
  issues: IssuesState;
  /** Claude analyses by SonarQube issue key. */
  analyses: Record<string, AiAnalysisState>;
  /** Issue keys selected for posting to GitHub. */
  selected: string[];
  /** Optional one-click Commit suggestions by issue key (only prepared on request). */
  suggestions: Record<string, SuggestionState>;
  /** Issue keys whose GitHub comment should include the prepared suggestion. */
  attachedSuggestions: string[];
  /** Latest GitHub posting result by issue key. */
  postResults: Record<string, PostCommentResult>;
  loadPullRequest: (url: string) => Promise<void>;
  reloadIssues: () => Promise<void>;
  analyzeIssue: (issueKey: string) => Promise<void>;
  analyzeAll: () => Promise<void>;
  toggleSelected: (issueKey: string, selected?: boolean) => void;
  prepareSuggestion: (issueKey: string) => Promise<void>;
  /** Attach/detach a prepared suggestion; `discard` also removes it. */
  setSuggestionAttached: (issueKey: string, attached: boolean, discard?: boolean) => void;
  recordPostResults: (results: PostCommentResult[]) => void;
  reset: () => void;
}

const AnalysisContext = createContext<AnalysisContextValue | null>(null);

const AI_CONCURRENCY = 3;

function omit<T>(record: Record<string, T>, key: string): Record<string, T> {
  const next = { ...record };
  delete next[key];
  return next;
}

const messageOf = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback;

/**
 * Holds the current analysis in memory only (no database). State survives client-side navigation
 * and is cleared on page refresh; the backend keeps analyses for an hour so they can be posted.
 */
export function AnalysisProvider({ children }: { children: React.ReactNode }) {
  const [pullRequest, setPullRequest] = useState<PullRequestState>({ status: 'idle' });
  const [issues, setIssues] = useState<IssuesState>({ status: 'idle' });
  const [analyses, setAnalyses] = useState<Record<string, AiAnalysisState>>({});
  const [selected, setSelected] = useState<string[]>([]);
  const [postResults, setPostResults] = useState<Record<string, PostCommentResult>>({});
  const [suggestions, setSuggestions] = useState<Record<string, SuggestionState>>({});
  const [attachedSuggestions, setAttachedSuggestions] = useState<string[]>([]);
  const inFlight = useRef<AbortController | null>(null);
  const aiController = useRef<AbortController>(new AbortController());
  const currentUrl = useRef<string | null>(null);
  const currentKey = useRef<string | null>(null);
  const analysesRef = useRef(analyses);
  analysesRef.current = analyses;
  const issuesRef = useRef(issues);
  issuesRef.current = issues;

  const startRequest = () => {
    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;
    return controller;
  };

  /** Clears AI state and cancels running analyses (new PR or reset). */
  const resetAi = () => {
    aiController.current.abort();
    aiController.current = new AbortController();
    setAnalyses({});
    setSelected([]);
    setPostResults({});
    setSuggestions({});
    setAttachedSuggestions([]);
  };

  const dropSuggestion = (issueKey: string) => {
    setSuggestions((prev) => omit(prev, issueKey));
    setAttachedSuggestions((prev) => prev.filter((key) => key !== issueKey));
  };

  const loadIssues = useCallback(async (url: string, controller: AbortController) => {
    setIssues({ status: 'loading' });
    try {
      const data = await fetchPullRequestIssues(url, controller.signal);
      if (controller.signal.aborted) return;
      setIssues({ status: 'success', data });
      if (currentKey.current) prHistory.setIssueCount(currentKey.current, data.issues.length);
    } catch (error) {
      if (!controller.signal.aborted) {
        setIssues({
          status: 'error',
          message: messageOf(error, 'Failed to load SonarQube issues.'),
        });
      }
    }
  }, []);

  const loadPullRequest = useCallback(
    async (url: string) => {
      const controller = startRequest();
      resetAi();
      currentUrl.current = url;
      setPullRequest({ status: 'loading', url });
      setIssues({ status: 'idle' });
      try {
        const data = await fetchPullRequest(url, controller.signal);
        if (controller.signal.aborted) return;
        setPullRequest({ status: 'success', url, data });
        const pr = data.pullRequest;
        currentKey.current = historyKey(pr.owner, pr.repo, pr.number);
        prHistory.record({
          key: currentKey.current,
          url: pr.htmlUrl,
          owner: pr.owner,
          repo: pr.repo,
          number: pr.number,
          title: pr.title,
          state: pr.state,
        });
      } catch (error) {
        if (!controller.signal.aborted) {
          setPullRequest({
            status: 'error',
            url,
            message: messageOf(error, 'Failed to load the Pull Request.'),
          });
        }
        return;
      }
      // Issues are loaded after the PR so the backend can reuse its cached PR data.
      await loadIssues(url, controller);
    },
    [loadIssues],
  );

  const reloadIssues = useCallback(async () => {
    if (!currentUrl.current) return;
    resetAi();
    await loadIssues(currentUrl.current, startRequest());
  }, [loadIssues]);

  const analyzeIssue = useCallback(async (issueKey: string) => {
    const url = currentUrl.current;
    if (!url) return;
    const { signal } = aiController.current;
    setAnalyses((prev) => ({ ...prev, [issueKey]: { status: 'loading' } }));
    // A regenerated analysis invalidates any suggestion prepared from the previous one.
    dropSuggestion(issueKey);
    try {
      const data = await fetchIssueAnalysis(url, issueKey, signal);
      if (signal.aborted) return;
      setAnalyses((prev) => ({ ...prev, [issueKey]: { status: 'success', data } }));
      // Analyzed issues are selected for posting by default; the user can untick them.
      setSelected((prev) => (prev.includes(issueKey) ? prev : [...prev, issueKey]));
    } catch (error) {
      if (signal.aborted) return;
      setAnalyses((prev) => ({
        ...prev,
        [issueKey]: { status: 'error', message: messageOf(error, 'Claude analysis failed.') },
      }));
    }
  }, []);

  const analyzeAll = useCallback(async () => {
    const state = issuesRef.current;
    if (state.status !== 'success') return;
    const queue = state.data.issues
      .map((issue) => issue.key)
      .filter((key) => {
        const current = analysesRef.current[key];
        return !current || current.status === 'error';
      });
    const worker = async () => {
      for (let key = queue.shift(); key; key = queue.shift()) await analyzeIssue(key);
    };
    await Promise.all(Array.from({ length: AI_CONCURRENCY }, worker));
  }, [analyzeIssue]);

  const toggleSelected = useCallback((issueKey: string, value?: boolean) => {
    setSelected((prev) => {
      const isSelected = prev.includes(issueKey);
      const next = value ?? !isSelected;
      if (next === isSelected) return prev;
      return next ? [...prev, issueKey] : prev.filter((key) => key !== issueKey);
    });
  }, []);

  const prepareSuggestion = useCallback(async (issueKey: string) => {
    const url = currentUrl.current;
    if (!url) return;
    const { signal } = aiController.current;
    setSuggestions((prev) => ({ ...prev, [issueKey]: { status: 'loading' } }));
    try {
      const data = await fetchCommitSuggestion(url, issueKey, signal);
      if (signal.aborted) return;
      setSuggestions((prev) => ({ ...prev, [issueKey]: { status: 'success', data } }));
      // The user asked for it, so attach it to the comment; they can detach it again.
      setAttachedSuggestions((prev) => (prev.includes(issueKey) ? prev : [...prev, issueKey]));
    } catch (error) {
      if (signal.aborted) return;
      setSuggestions((prev) => ({
        ...prev,
        [issueKey]: {
          status: 'error',
          message: messageOf(error, 'Could not prepare the suggestion.'),
        },
      }));
    }
  }, []);

  const setSuggestionAttached = useCallback(
    (issueKey: string, attached: boolean, discard = false) => {
      if (discard) setSuggestions((prev) => omit(prev, issueKey));
      setAttachedSuggestions((prev) => {
        const without = prev.filter((key) => key !== issueKey);
        return attached && !discard ? [...without, issueKey] : without;
      });
    },
    [],
  );

  const recordPostResults = useCallback((results: PostCommentResult[]) => {
    setPostResults((prev) => ({
      ...prev,
      ...Object.fromEntries(results.map((result) => [result.issueKey, result])),
    }));
  }, []);

  const reset = useCallback(() => {
    inFlight.current?.abort();
    resetAi();
    currentUrl.current = null;
    currentKey.current = null;
    setPullRequest({ status: 'idle' });
    setIssues({ status: 'idle' });
  }, []);

  const value = useMemo(
    () => ({
      pullRequest,
      issues,
      analyses,
      selected,
      suggestions,
      attachedSuggestions,
      postResults,
      loadPullRequest,
      reloadIssues,
      analyzeIssue,
      analyzeAll,
      toggleSelected,
      prepareSuggestion,
      setSuggestionAttached,
      recordPostResults,
      reset,
    }),
    [
      pullRequest,
      issues,
      analyses,
      selected,
      suggestions,
      attachedSuggestions,
      postResults,
      loadPullRequest,
      reloadIssues,
      analyzeIssue,
      analyzeAll,
      toggleSelected,
      prepareSuggestion,
      setSuggestionAttached,
      recordPostResults,
      reset,
    ],
  );

  return <AnalysisContext.Provider value={value}>{children}</AnalysisContext.Provider>;
}

export function useAnalysis(): AnalysisContextValue {
  const context = useContext(AnalysisContext);
  if (!context) throw new Error('useAnalysis must be used inside <AnalysisProvider>.');
  return context;
}
