"use client";

/**
 * Ask Peakhour — thread history hooks. Read-only helpers over the /v1/ask thread
 * endpoints, scoped server-side to the current operator.
 */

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
    onSettled: () => qc.invalidateQueries({ queryKey: ["ask-threads"] }),
  });
}

/** The conversations a search keeps: the query matches the title or the business name, ignoring case. */
export function filterThreads<T extends { title: string | null }>(threads: T[], query: string, businessNameOf: (t: T) => string | null): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return threads;
  return threads.filter((t) => (t.title ?? "Untitled conversation").toLowerCase().includes(q) || (businessNameOf(t) ?? "").toLowerCase().includes(q));
}
