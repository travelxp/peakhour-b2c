"use client";

/**
 * Ask Peakhour — thread history hooks. Read-only helpers over the /v1/ask thread
 * endpoints, scoped server-side to the current operator.
 */

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { askThreadsApi } from "@/lib/api/ask";

export interface AskThreadSummary {
  threadId: string;
  title: string | null;
  updatedAt: string;
  lastPageContext: { routeKey?: string } | null;
  /** The business the thread belongs to (K0). Absent on threads read from an api that does not send it yet. */
  businessId?: string | null;
}

export interface AskThreadDetail {
  threadId: string;
  title: string | null;
  messages: unknown[];
  /** toolCallIds of the cards the member already confirmed (K0). Missing on an api that does not send it yet: read as none. */
  confirmedCards?: string[];
  lastPageContext: { routeKey?: string } | null;
}

/** The operator's recent Ask threads in the current business (metadata only). */
export function useAskThreads() {
  return useQuery({
    queryKey: ["ask-threads"],
    queryFn: () => api.get<{ threads: AskThreadSummary[] }>("/v1/ask/threads"),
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
  });
}

/** Rename a conversation. The list is read again on settle, so a failed rename shows the old title. */
export function useRenameAskThread() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ threadId, title }: { threadId: string; title: string }) => askThreadsApi.rename(threadId, title),
    onSettled: () => qc.invalidateQueries({ queryKey: ["ask-threads"] }),
  });
}

/** Delete a conversation (the api soft-deletes it). */
export function useDeleteAskThread() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (threadId: string) => askThreadsApi.remove(threadId),
    onSuccess: (_r, threadId) => qc.removeQueries({ queryKey: ["ask-thread", threadId] }),
    onSettled: () => qc.invalidateQueries({ queryKey: ["ask-threads"] }),
  });
}

/** The conversations a search keeps: the query matches the title or the business name, ignoring case. */
export function filterThreads<T extends { title: string | null }>(threads: T[], query: string, businessNameOf: (t: T) => string | null): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return threads;
  return threads.filter((t) => (t.title ?? "Untitled conversation").toLowerCase().includes(q) || (businessNameOf(t) ?? "").toLowerCase().includes(q));
}

/** Confirmed card ids this session, so a remount of a card (or the thread) never re-arms Confirm even before the api reports it. */
const sessionConfirmed = new Set<string>();
export function resetSessionConfirmed() {
  sessionConfirmed.clear();
}

/**
 * The confirmed cards of a thread: the api's `confirmedCards` (when the thread was read) plus this session's. `mark` records one in the
 * session at once, tells the api, and a failure there is ignored: the action has already run.
 */
export function useConfirmedCards(threadId: string) {
  const qc = useQueryClient();
  const saved = useQuery({
    queryKey: ["ask-thread", threadId],
    queryFn: () => api.get<AskThreadDetail>(`/v1/ask/threads/${threadId}`),
    enabled: false,
    select: (d) => d.confirmedCards ?? [],
  });
  const [version, setVersion] = useState(0);
  const savedIds = saved.data;
  const ids = useMemo(() => {
    const all = new Set<string>(savedIds ?? []);
    for (const k of sessionConfirmed) if (k.startsWith(`${threadId}:`)) all.add(k.slice(threadId.length + 1));
    return all;
    // `version` changes when this session confirms a card: the module-level set is what it re-reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedIds, threadId, version]);
  const mark = (toolCallId: string) => {
    sessionConfirmed.add(`${threadId}:${toolCallId}`);
    setVersion((v) => v + 1);
    askThreadsApi.cardConfirmed(threadId, toolCallId).catch(() => undefined);
    qc.setQueryData<AskThreadDetail>(["ask-thread", threadId], (d) => (d ? { ...d, confirmedCards: [...(d.confirmedCards ?? []), toolCallId] } : d));
  };
  return { ids, mark };
}
