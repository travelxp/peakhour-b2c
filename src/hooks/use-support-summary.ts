"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { TicketSummary } from "@/lib/api/support";

/** The key every Support read shares for the summary (the full key set is in use-support.ts). */
export const SUPPORT_SUMMARY_KEY = ["support", "summary"] as const;

/**
 * How many tickets are open and how many wait on this person. One small read, shared by the sidebar dot, the page banner and the dialog.
 * It lives apart from the rest of the Support hooks so the sidebar (on every Console page) carries only this, not the staff queue's.
 */
export function useSupportSummary(options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: SUPPORT_SUMMARY_KEY,
    queryFn: () => api.get<TicketSummary>("/v1/feedback/summary"),
    staleTime: 60_000,
    refetchOnWindowFocus: true,
    enabled: options.enabled ?? true,
  });
}
