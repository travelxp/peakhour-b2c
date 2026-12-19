"use client";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  staffSupportApi,
  supportApi,
  type CreateTicketBody,
  type MerchantTab,
  type StaffListParams,
  type TicketOutcome,
  type TicketUrgency,
} from "@/lib/api/support";

export const supportKeys = {
  all: ["support"] as const,
  summary: ["support", "summary"] as const,
  list: (tab: MerchantTab) => ["support", "list", tab] as const,
  detail: (id: string) => ["support", "detail", id] as const,
  attachment: (id: string, staff: boolean) => ["support", "attachment", staff ? "staff" : "merchant", id] as const,
  staffAll: ["support", "staff"] as const,
  staffList: (p: Omit<StaffListParams, "cursor">) => ["support", "staff", "list", p.tab, p.q ?? "", p.category ?? "", p.urgency ?? ""] as const,
  staffDetail: (id: string) => ["support", "staff", "detail", id] as const,
  staffPeople: ["support", "staff", "people"] as const,
};

/** How many tickets are open and how many wait on this person. One small read, shared by the sidebar dot, the page banner and the dialog. */
export function useSupportSummary(options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: supportKeys.summary,
    queryFn: () => supportApi.summary(),
    staleTime: 60_000,
    refetchOnWindowFocus: true,
    enabled: options.enabled ?? true,
  });
}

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
export function useAttachmentUrl(id: string, staff = false) {
  return useQuery({
    queryKey: supportKeys.attachment(id, staff),
    queryFn: () => (staff ? staffSupportApi.attachmentUrl(id) : supportApi.attachmentUrl(id)),
    staleTime: 4 * 60_000,
    gcTime: 5 * 60_000,
  });
}

export function useCreateSupportTicket() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateTicketBody) => supportApi.create(body),
    onSuccess: () => void qc.invalidateQueries({ queryKey: supportKeys.all }),
  });
}

export function useReplyToTicket(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { body: string; attachmentIds?: string[] }) => supportApi.reply(id, v),
    onSuccess: () => void qc.invalidateQueries({ queryKey: supportKeys.all }),
  });
}

export function useReopenTicket(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => supportApi.reopen(id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: supportKeys.all }),
  });
}

// ── Staff ────────────────────────────────────────────────────

export function useStaffList(p: Omit<StaffListParams, "cursor">) {
  return useInfiniteQuery({
    queryKey: supportKeys.staffList(p),
    queryFn: ({ pageParam }) => staffSupportApi.list({ ...p, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    staleTime: 15_000,
    refetchInterval: 60_000,
  });
}

export function useStaffDetail(id: string | null) {
  return useQuery({
    queryKey: supportKeys.staffDetail(id ?? ""),
    queryFn: () => staffSupportApi.detail(id as string),
    enabled: !!id,
    staleTime: 10_000,
  });
}

export function useStaffPeople() {
  return useQuery({ queryKey: supportKeys.staffPeople, queryFn: () => staffSupportApi.staff(), staleTime: 10 * 60_000 });
}

/** Every staff action refreshes the list (counts move) and this ticket. */
export function useStaffActions(id: string) {
  const qc = useQueryClient();
  const refresh = () => void qc.invalidateQueries({ queryKey: supportKeys.staffAll });
  return {
    take: useMutation({ mutationFn: () => staffSupportApi.take(id), onSuccess: refresh }),
    patch: useMutation({ mutationFn: (b: { assignedToId?: string; urgency?: TicketUrgency; status?: "working" | "waiting" }) => staffSupportApi.patch(id, b), onSuccess: refresh }),
    message: useMutation({
      mutationFn: (b: { body: string; audience: "customer" | "team"; waitForCustomer?: boolean }) => staffSupportApi.message(id, b),
      onSuccess: refresh,
    }),
    done: useMutation({ mutationFn: (b: { outcome: TicketOutcome; note?: string; duplicateOfId?: string }) => staffSupportApi.done(id, b), onSuccess: refresh }),
    link: useMutation({ mutationFn: (duplicateOfId: string) => staffSupportApi.link(id, duplicateOfId), onSuccess: refresh }),
    setKnown: useMutation({ mutationFn: (b: { title: string; active: boolean }) => staffSupportApi.setKnown(id, b), onSuccess: refresh }),
    analyze: useMutation({ mutationFn: () => staffSupportApi.analyze(id), onSuccess: refresh }),
  };
}
