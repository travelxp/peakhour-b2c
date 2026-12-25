"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { useActiveStore } from "@/providers/active-store-provider";
import { useBusinessZoneState } from "@/providers/business-zone-provider";
import { CARTS_ALL_KEY, type AllCartsPage } from "@/lib/carts-all";

/**
 * Every abandoned checkout of the page's window, a page at a time.
 * ★THE ANSWER HOLDS SHOPPERS' CONTACT DETAILS: the key carries the user, business and store, and `gcTime: 0` drops the rows from memory the moment any of them changes or the page is left. Never persisted.
 */
export function useAllCarts(w: { from: string; to: string }) {
  // ★the days are the business's: the api is told the zone, and nothing is read until it is known
  const zone = useBusinessZoneState()?.zone ?? null;
  const store = useActiveStore();
  const { isAuthenticated, user, org, business } = useAuth();
  return useInfiniteQuery<AllCartsPage, Error, { pages: AllCartsPage[] }, readonly unknown[], string | null>({
    queryKey: [CARTS_ALL_KEY, user?._id ?? null, org?._id ?? null, business?._id ?? null, store.merchantId ?? null, w.from, w.to, zone],
    queryFn: ({ pageParam }) => api.get<AllCartsPage>(store.path(`/v1/commerce/carts/list?from=${w.from}&to=${w.to}&tz=${encodeURIComponent(zone!)}${pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : ""}`)),
    initialPageParam: null,
    getNextPageParam: (last) => (last.support === "listed" ? last.nextCursor : null),
    enabled: isAuthenticated && !!org?._id && !!business?._id && !!zone,
    gcTime: 0,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    retry: false,
  });
}
