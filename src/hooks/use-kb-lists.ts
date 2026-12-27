"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import type { KbRequest, KbSuggestionsResponse } from "@/lib/knowledge-base";

// The two lists that feed the Shopper assistant tab counts. Kept apart from use-knowledge-base (policy builder, uploads, coverage) so the page
// shell does not load all of that to show two numbers; use-knowledge-base re-exports both and invalidates these keys.
export const REQUESTS_KEY = "kb-requests";
export const SUGGESTIONS_KEY = "kb-suggestions";

export function useKbRequests() {
  const { isAuthenticated, org, business } = useAuth();
  return useQuery<{ requests: KbRequest[] }>({
    queryKey: [REQUESTS_KEY, org?._id ?? null, business?._id ?? null],
    queryFn: () => api.get("/v1/kb/requests"),
    enabled: isAuthenticated && !!org?._id,
    retry: false,
  });
}

/** GET /v1/kb/suggestions: the drafted answers (most-asked first) and what was routed to Catalog Manager and the Inbox. */
export function useKbSuggestions() {
  const { isAuthenticated, org, business } = useAuth();
  return useQuery<KbSuggestionsResponse>({
    queryKey: [SUGGESTIONS_KEY, org?._id ?? null, business?._id ?? null],
    queryFn: () => api.get("/v1/kb/suggestions"),
    enabled: isAuthenticated && !!org?._id,
    retry: false,
  });
}

/**
 * The number on the Knowledge base tab: the active answers in the knowledge base (`total` of GET /v1/kb/entries?status=active). One row is read, never the list.
 * Its key starts with the entries list's own, so every edit that refreshes the list refreshes this count.
 */
export function useKbEntryCount() {
  const { isAuthenticated, org, business } = useAuth();
  return useQuery<number>({
    queryKey: ["kb-entries", org?._id ?? null, business?._id ?? null, "count"],
    queryFn: async () => (await api.get<{ total: number }>("/v1/kb/entries", { status: "active", limit: "1" })).total,
    enabled: isAuthenticated && !!org?._id,
    retry: false,
  });
}
