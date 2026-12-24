"use client";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { SUPPORT_SUMMARY_KEY } from "./use-support-summary";
import {
  supportApi,
  type CreateTicketBody,
  type MerchantTab,
} from "@/lib/api/support";

export { useSupportSummary } from "./use-support-summary";

export const supportKeys = {
  all: ["support"] as const,
  summary: SUPPORT_SUMMARY_KEY,
  list: (tab: MerchantTab) => ["support", "list", tab] as const,
  detail: (id: string) => ["support", "detail", id] as const,
  attachment: (id: string) => ["support", "attachment", id] as const,
};

/** The list for a tab. The first page carries the counts for every chip, so switching a chip never waits on a second call to know them. */
export function useSupportList(tab: MerchantTab) {
  return useInfiniteQuery({
    queryKey: supportKeys.list(tab),
    queryFn: ({ pageParam }) => supportApi.list(tab, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    staleTime: 30_000,
  });
}

export function useSupportDetail(id: string | null) {
  return useQuery({
    queryKey: supportKeys.detail(id ?? ""),
    queryFn: () => supportApi.detail(id as string),
    enabled: !!id,
    staleTime: 15_000,
  });
}

/** A short-lived link to one file; refreshed before it runs out. */
export function useAttachmentUrl(id: string) {
  return useQuery({
    queryKey: supportKeys.attachment(id),
    queryFn: () => supportApi.attachmentUrl(id),
    // A signed link is not data that goes stale with the ticket: it is fetched once and renewed only shortly before it runs out.
    staleTime: Infinity,
    gcTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchInterval: (q) => {
      const at = q.state.data ? Date.parse(q.state.data.expiresAt) : NaN;
      return Number.isFinite(at) ? Math.max(10_000, at - Date.now() - 60_000) : false;
    },
  });
}

/** A change to a ticket refreshes what shows the ticket, never the attachment links (those refresh on their own expiry). */
function invalidateTickets(qc: QueryClient) {
  for (const queryKey of [supportKeys.summary, ["support", "list"], ["support", "detail"]]) void qc.invalidateQueries({ queryKey });
}

export function useCreateSupportTicket() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateTicketBody) => supportApi.create(body),
    onSuccess: () => invalidateTickets(qc),
  });
}

export function useReplyToTicket(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { body: string; attachmentIds?: string[] }) => supportApi.reply(id, v),
    onSuccess: () => invalidateTickets(qc),
  });
}

export function useReopenTicket(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => supportApi.reopen(id),
    onSuccess: () => invalidateTickets(qc),
  });
}
