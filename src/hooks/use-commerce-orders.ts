"use client";

import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { COD_ORDERS_KEY } from "@/hooks/use-commerce-cod-orders";
import { ordersPaths, type OrdersChannel, type OrdersList, type OrdersSummary, type OrdersTab } from "@/lib/api/commerce-orders";

/**
 * Commerce > Orders, every order of every store. ★NO `merchantId`: the reads cover the business's stores. ★The keys sit under the cash-on-delivery hooks' key, so a release or a cancel re-reads these too.
 * The summary is ONE read shared by the Orders page and Commerce home, so the two never differ.
 */
function useScope() {
  const { isAuthenticated, org, business } = useAuth();
  return { enabled: isAuthenticated && !!org?._id && !!business?._id, base: [COD_ORDERS_KEY, org?._id ?? null, business?._id ?? null, "every-order"] as const };
}

/** True when the api on the other end has no such route (it is older than this page): the caller keeps what it drew before. */
export const isMissingRoute = (error: unknown): boolean => (error as { status?: number } | null)?.status === 404;

export function useOrdersSummary(w: { from: string; to: string }, channel: OrdersChannel = "all", enabled = true) {
  const s = useScope();
  return useQuery<OrdersSummary>({
    queryKey: [...s.base, "summary", w.from, w.to, channel],
    queryFn: () => api.get<OrdersSummary>(ordersPaths.summary(w, channel)),
    enabled: s.enabled && enabled,
    staleTime: 30_000,
    retry: false,
    placeholderData: keepPreviousData,
  });
}

export function useOrdersList(w: { from: string; to: string }, filter: { channel: OrdersChannel; tab: OrdersTab; includeTest: boolean }, enabled = true) {
  const s = useScope();
  return useInfiniteQuery<OrdersList>({
    queryKey: [...s.base, "list", w.from, w.to, filter.channel, filter.tab, filter.includeTest],
    queryFn: ({ pageParam }) => api.get<OrdersList>(ordersPaths.list(w, filter, pageParam as string | null)),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => (last.available ? last.nextCursor : null),
    enabled: s.enabled && enabled,
    staleTime: 30_000,
    retry: false,
  });
}
