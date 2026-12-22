"use client";

/**
 * Ask Peakhour — thread hooks over the /v1/ask thread endpoints, scoped server-side to the current operator.
 * Read: the list (optionally across every business the member belongs to) and one transcript.
 * Write: rename, delete (a soft delete) and a thumbs up/down on one answer. The wire shapes are in peakhour-api `src/v1/ai/ask/README.md`.
 */

import { useCallback, useMemo, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

export interface AskThreadSummary {
  threadId: string;
  title: string | null;
  updatedAt: string;
  lastPageContext: { routeKey?: string } | null;
  /** The business the thread was asked in, and its name (null when the member can no longer see it). */
  businessId: string;
  businessName: string | null;
  /** True when it belongs to the business that is open now; a thread of another business needs a business switch before it can be opened. */
  isCurrentBusiness: boolean;
}

export type AskFeedbackValue = "up" | "down";

export interface AskThreadDetail {
  threadId: string;
  title: string | null;
  businessId: string;
  /** When the api last saved the thread (ISO). Missing on an api that does not send it: read as unknown. */
  updatedAt?: string;
  /** UI messages; an assistant message the person rated carries `feedback`. */
  messages: unknown[];
  /** toolCallIds of the cards the member already confirmed (K0). Missing on an api that does not send it yet: read as none. */
  confirmedCards?: string[];
  /** Who answered each interactive part and when (the first name and an ISO time). Missing on an older api or thread: read as none. */
  answeredParts?: Array<{ key: string; by: string; at: string }>;
  lastPageContext: { routeKey?: string } | null;
}

export interface AskThreadsQuery {
  /** "all": every business of the organization the member belongs to. Default: the open business. */
  scope?: "all";
  /** Title contains (server side). */
  q?: string;
}

/** The query string of a thread-list request; empty when nothing is asked. Pure, for tests. */
export function askThreadsPath(opts: AskThreadsQuery = {}): string {
  const p = new URLSearchParams();
  if (opts.scope === "all") p.set("scope", "all");
  const q = opts.q?.trim();
  if (q) p.set("q", q);
  const s = p.toString();
  return `/v1/ask/threads${s ? `?${s}` : ""}`;
}

/** The operator's recent Ask threads (metadata only), newest first. */
export function useAskThreads(opts: AskThreadsQuery = {}) {
  return useQuery({
    queryKey: ["ask-threads", opts.scope ?? "business", opts.q?.trim() ?? ""],
    queryFn: () => api.get<{ threads: AskThreadSummary[] }>(askThreadsPath(opts)),
    // A new search keeps the last list on screen until the answer arrives, so the list does not flash empty on each keystroke.
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: false,
  });
}

/** One thread's full transcript. Disabled until a threadId is provided. */
export function useAskThread(threadId: string | null) {
  return useQuery({
    queryKey: ["ask-thread", threadId],
    queryFn: () => api.get<AskThreadDetail>(`/v1/ask/threads/${threadId}`),
    enabled: Boolean(threadId),
    refetchOnWindowFocus: false,
    // A thread that is gone (404) will not come back: no retries, so reopening quietly starts a new conversation at once.
    retry: (count, e) => (e as { status?: number } | null)?.status !== 404 && count < 3,
  });
}

/** Rename a thread; the list is refreshed. */
export function useRenameAskThread() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ threadId, title }: { threadId: string; title: string }) => api.patch<{ threadId: string; title: string }>(`/v1/ask/threads/${threadId}`, { title }),
    // On settle, so a failed rename shows the old title again.
    onSettled: (_r, _e, { threadId }) => {
      qc.invalidateQueries({ queryKey: ["ask-threads"] });
      qc.invalidateQueries({ queryKey: ["ask-thread", threadId] });
    },
  });
}

/** Delete a thread (soft); the list is refreshed. */
export function useDeleteAskThread() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ threadId }: { threadId: string }) => api.delete<{ threadId: string; deleted: true }>(`/v1/ask/threads/${threadId}`),
    onSuccess: (_r, { threadId }) => qc.removeQueries({ queryKey: ["ask-thread", threadId] }),
    onSettled: () => qc.invalidateQueries({ queryKey: ["ask-threads"] }),
  });
}

/** The person pressed Confirm on an action card: the api remembers it on the thread, and the thread read is refreshed. */
export function useMarkAskCardConfirmed() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ threadId, toolCallId }: { threadId: string; toolCallId: string }) =>
      api.post<{ threadId: string; toolCallId: string }>(`/v1/ask/threads/${threadId}/cards/${encodeURIComponent(toolCallId)}/confirmed`),
    onSuccess: (_r, { threadId }) => qc.invalidateQueries({ queryKey: ["ask-thread", threadId] }),
  });
}

/** The person answered an interactive part (K11) without sending a message (a saved setting): the api remembers it as `u:<key>` so a reload shows it read-only. */
export function useMarkAskPartAnswered() {
  return useMutation({
    mutationFn: ({ threadId, key }: { threadId: string; key: string }) => api.post<{ threadId: string; key: string }>(`/v1/ask/threads/${threadId}/parts/${encodeURIComponent(key)}/answered`),
  });
}

/** Thumbs up/down on one assistant message; `value: null` clears it. */
export function useAskFeedback() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ threadId, messageId, value }: { threadId: string; messageId: string; value: AskFeedbackValue | null }) =>
      api.post<{ threadId: string; messageId: string; value: AskFeedbackValue | null }>(`/v1/ask/threads/${threadId}/feedback`, { messageId, value }),
    onSuccess: (_r, { threadId }) => qc.invalidateQueries({ queryKey: ["ask-thread", threadId] }),
  });
}

/** The chip words by tool name (served by the api from its helpers): lets a chip say what it is doing before the tool has finished. */
export function useAskLabels() {
  return useQuery({
    queryKey: ["ask-labels"],
    queryFn: () => api.get<{ labels: Record<string, string> }>("/v1/ask/labels"),
    staleTime: 60 * 60 * 1000,
    refetchOnWindowFocus: false,
  });
}

export interface AskExamplesResult {
  area: string | null;
  questions: string[];
  reads: Array<{ area: string; text: string }>;
}

/** Example questions for the page (its area's), and what Ask can read, for the empty state. */
export function useAskExamples(routeKey: string) {
  return useQuery({
    queryKey: ["ask-examples", routeKey],
    queryFn: () => api.get<AskExamplesResult>(`/v1/ask/examples?routeKey=${encodeURIComponent(routeKey)}`),
    staleTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
  });
}

/** Confirmed card ids this session, so a remount of a card (or the thread) never re-arms Confirm even before the api reports it. */
const sessionConfirmed = new Set<string>();

/**
 * The confirmed cards of a thread: the api's `confirmedCards` (when the thread was read) plus this session's. `mark` records one in the
 * session at once and tells the api (`useMarkAskCardConfirmed`); a failure there is ignored: the action has already run.
 */
export function useConfirmedCards(threadId: string) {
  const qc = useQueryClient();
  const markOnApi = useMarkAskCardConfirmed();
  const markPartOnApi = useMarkAskPartAnswered();
  const saved = useQuery({
    queryKey: ["ask-thread", threadId],
    queryFn: () => api.get<AskThreadDetail>(`/v1/ask/threads/${threadId}`),
    enabled: false,
    select: (d) => d.confirmedCards ?? [],
  });
  const answeredSaved = useQuery({
    queryKey: ["ask-thread", threadId],
    queryFn: () => api.get<AskThreadDetail>(`/v1/ask/threads/${threadId}`),
    enabled: false,
    select: (d) => d.answeredParts,
  });
  const answeredList = answeredSaved.data;
  /** Part key to who answered and when; the same Map while the list is the same. */
  const answeredBy = useMemo(() => new Map((answeredList ?? []).map((e) => [e.key, { by: e.by, at: e.at }] as const)), [answeredList]);
  const [version, setVersion] = useState(0);
  const savedIds = saved.data;
  const ids = useMemo(() => {
    const all = new Set<string>(savedIds ?? []);
    for (const k of sessionConfirmed) if (k.startsWith(`${threadId}:`)) all.add(k.slice(threadId.length + 1));
    return all;
    // `version` changes when this session confirms a card: the module-level set is what it re-reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedIds, threadId, version]);
  const { mutate: markOnApiMutate } = markOnApi;
  const mark = useCallback((toolCallId: string) => {
    sessionConfirmed.add(`${threadId}:${toolCallId}`);
    setVersion((v) => v + 1);
    // The action already ran, so a refused mark is not shown to the member; in development it is logged, since the card would show open again after a reload.
    markOnApiMutate({ threadId, toolCallId }, { onError: (err) => { if (process.env.NODE_ENV !== "production") console.warn(`Ask: could not save that card ${toolCallId} as confirmed`, err); } });
    qc.setQueryData<AskThreadDetail>(["ask-thread", threadId], (d) => (d ? { ...d, confirmedCards: [...(d.confirmedCards ?? []), toolCallId] } : d));
  }, [threadId, markOnApiMutate, qc]);
  const { mutate: markPartMutate } = markPartOnApi;
  /** An answer part is answered: read-only at once in this session, and remembered by the api (a failure there only means it shows open again after a reload). */
  const markPart = useCallback((key: string) => {
    const entry = `u:${key}`;
    sessionConfirmed.add(`${threadId}:${entry}`);
    setVersion((v) => v + 1);
    markPartMutate({ threadId, key });
    // This session's answer reads "Picked by You" until a reload brings the api's name.
    qc.setQueryData<AskThreadDetail>(["ask-thread", threadId], (d) => (d ? { ...d, confirmedCards: [...(d.confirmedCards ?? []), entry], answeredParts: [...(d.answeredParts ?? []).filter((e) => e.key !== key), { key, by: "You", at: new Date().toISOString() }] } : d));
  }, [threadId, markPartMutate, qc]);
  return { ids, mark, markPart, answeredBy };
}
