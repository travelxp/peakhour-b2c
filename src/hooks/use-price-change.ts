"use client";

import { useQuery } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { api } from "@/lib/api";
import { awaitingProvider, subscribeApproval } from "@/lib/price-approval-return";
import type { MerchantPriceChange } from "@/lib/price-change";
import { useAuth } from "@/providers/auth-provider";

export const PRICE_CHANGE_KEY = "/v1/billing/price-change";

/** While the provider's word is awaited the api is asked again this often. */
const WAITING_POLL_MS = 5_000;

/** The business's one change to show, or null. ★A failed read is `isError` with no data: it is never "nothing is changing". */
export function usePriceChange() {
  const { org, business } = useAuth();
  return useQuery({
    queryKey: [PRICE_CHANGE_KEY, org?._id ?? null, business?._id ?? null],
    queryFn: () => api.get<MerchantPriceChange | null>(PRICE_CHANGE_KEY),
    enabled: !!org?._id && !!business?._id,
    staleTime: 60_000,
    refetchInterval: (q) => {
      const c = q.state.data;
      return c && c.state !== "approved" && awaitingProvider(c.id) ? WAITING_POLL_MS : false;
    },
  });
}

/** Whether this person has come back from the provider for this change and the api has not said approved yet. */
export function useAwaitingProvider(change: MerchantPriceChange): boolean {
  const back = useSyncExternalStore(subscribeApproval, () => awaitingProvider(change.id), () => false);
  return back && change.state !== "approved";
}
