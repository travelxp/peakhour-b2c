"use client";

import { useInfiniteQuery, useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { contentCreate, type CreateDraftPage } from "@/lib/api/content-create";
import { needsOkKeys } from "@/hooks/use-needs-ok";
import { useAuth } from "@/providers/auth-provider";

/**
 * The Drafts list of Create: every open Create draft of THIS business, newest first, paged. The keys carry the business id, so a switch of business can never show the other one's drafts from cache.
 * The two counts come with every page (the api's `countCreateDrafts`, the number Needs your OK's "Your drafts" tile shows).
 */
export const draftsKey = (businessId: string | undefined) => ["content-create-drafts", businessId ?? "none"] as const;

/** ONE place that says which reads a change of a draft makes stale: the Drafts list (every page, Mine and Everyone), "continue your draft", and Needs your OK's tile. */
export function invalidateCreateLists(qc: QueryClient) {
  // every business's list: they are keyed by business, and only the one on screen is ever read
  void qc.invalidateQueries({ queryKey: ["content-create-drafts"] });
  void qc.invalidateQueries({ queryKey: ["content-create-latest"] });
  void qc.invalidateQueries({ queryKey: needsOkKeys.queue });
}

export function useCreateDrafts(mine: boolean, enabled = true) {
  const businessId = useAuth().business?._id;
  const q = useInfiniteQuery({
    queryKey: [...draftsKey(businessId), mine ? "mine" : "everyone"],
    enabled: enabled && !!businessId,
    staleTime: 30_000,
    retry: false,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => contentCreate.list({ mine, cursor: pageParam }),
    getNextPageParam: (last: CreateDraftPage) => last.next,
  });
  const pages = q.data?.pages ?? [];
  return {
    drafts: pages.flatMap((p) => p.drafts),
    counts: pages[0]?.counts ?? null,
    loading: q.isPending,
    error: q.isError ? (q.error instanceof Error ? q.error.message : "The drafts could not be read.") : null,
    more: q.hasNextPage,
    loadingMore: q.isFetchingNextPage,
    loadMore: () => void q.fetchNextPage(),
    retry: () => void q.refetch(),
  };
}

/** Throw a draft away. The list, the "continue" line and Needs your OK's tile read it again. */
export function useDiscardDraft(onDeleted?: (id: string) => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => contentCreate.discard(id),
    // on the hook (not on a press): it still runs when the box that pressed Delete has closed and unmounted
    onSuccess: (_r, id) => onDeleted?.(id),
    onSettled: () => invalidateCreateLists(qc),
  });
}
