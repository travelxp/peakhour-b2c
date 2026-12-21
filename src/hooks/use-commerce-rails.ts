"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { useActiveStore } from "@/providers/active-store-provider";
import { railPaths, type AddRailAnswer, type NewRailAnswer, type PlacementsData, type RailsData, type RailSuggestionsData } from "@/lib/api/commerce-rails";

/**
 * Commerce > Smart rails (GET /v1/commerce/rails and its writes). ★EVERY KEY NAMES THE ORG, THE BUSINESS AND THE STORE (as use-commerce-offers does).
 * The writes are never optimistic: a rail is on the store or it is not, so the page moves only when the api has answered.
 */
export const RAILS_KEY = "commerce-rails";

function useKey(part: string) {
  const store = useActiveStore();
  const { org, business } = useAuth();
  return [RAILS_KEY, part, org?._id ?? null, business?._id ?? null, store.merchantId ?? null] as const;
}

export function useRails() {
  const store = useActiveStore();
  const { isAuthenticated, org, business } = useAuth();
  return useQuery<RailsData>({
    queryKey: useKey("list"),
    queryFn: () => api.get<RailsData>(store.path(railPaths.list)),
    enabled: isAuthenticated && !!org?._id && !!business?._id,
    staleTime: 30_000,
    retry: false,
  });
}

/** Suggestions are their own read, so the table shows without waiting for them. */
export function useRailSuggestions() {
  const store = useActiveStore();
  const { isAuthenticated, org, business } = useAuth();
  return useQuery<RailSuggestionsData>({
    queryKey: useKey("suggestions"),
    queryFn: () => api.get<RailSuggestionsData>(store.path(railPaths.suggestions)),
    enabled: isAuthenticated && !!org?._id && !!business?._id,
    staleTime: 30_000,
    retry: false,
  });
}

/** The theme check reads the store's theme, so it is its own, slower read: the table shows first and "Where" fills in. */
export function useRailPlacements(enabled: boolean) {
  const store = useActiveStore();
  const { isAuthenticated, org, business } = useAuth();
  return useQuery<PlacementsData>({
    queryKey: useKey("placements"),
    queryFn: () => api.get<PlacementsData>(store.path(railPaths.placements)),
    enabled: enabled && isAuthenticated && !!org?._id && !!business?._id,
    staleTime: 60_000,
    retry: false,
  });
}

function useRefresh() {
  const qc = useQueryClient();
  const { org, business } = useAuth();
  const orgId = org?._id ?? null;
  const businessId = business?._id ?? null;
  return () => Promise.all([qc.invalidateQueries({ queryKey: [RAILS_KEY, "list", orgId, businessId] }), qc.invalidateQueries({ queryKey: [RAILS_KEY, "placements", orgId, businessId] }), qc.invalidateQueries({ queryKey: [RAILS_KEY, "suggestions", orgId, businessId] })]).then(() => undefined);
}

/** Make a Draft from a suggestion. It never reaches shoppers until Publish. */
export function useAddRailFromSuggestion() {
  const store = useActiveStore();
  const refresh = useRefresh();
  return useMutation<AddRailAnswer, Error, { railType: string }>({
    mutationFn: ({ railType }) => api.post<AddRailAnswer>(store.path(railPaths.fromSuggestion), { railType }),
    onSettled: refresh,
  });
}

export function usePublishRail() {
  const store = useActiveStore();
  const refresh = useRefresh();
  return useMutation<unknown, Error, { zoneId: string }>({
    mutationFn: ({ zoneId }) => api.post(store.path(railPaths.publish(zoneId)), {}),
    onSettled: refresh,
  });
}

export function useUnpublishRail() {
  const store = useActiveStore();
  const refresh = useRefresh();
  return useMutation<unknown, Error, { zoneId: string }>({
    mutationFn: ({ zoneId }) => api.post(store.path(railPaths.unpublish(zoneId)), {}),
    onSettled: refresh,
  });
}

export function useEndRailTest() {
  const store = useActiveStore();
  const refresh = useRefresh();
  return useMutation<unknown, Error, { zoneId: string; winner: "a" | "b" }>({
    mutationFn: ({ zoneId, winner }) => api.post(store.path(railPaths.endTest(zoneId)), { winner }),
    onSettled: refresh,
  });
}

/** "New rail": a free Draft of one of the kinds on offer. It never reaches shoppers until Publish. */
export function useCreateRail() {
  const store = useActiveStore();
  const refresh = useRefresh();
  return useMutation<NewRailAnswer, Error, { railType: string; title?: string }>({
    mutationFn: (body) => api.post<NewRailAnswer>(store.path(railPaths.create), body),
    onSettled: refresh,
  });
}
