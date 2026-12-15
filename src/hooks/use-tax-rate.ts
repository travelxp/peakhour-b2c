"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { useActiveStore } from "@/providers/active-store-provider";
import { invalidateMarginReads } from "@/hooks/commerce-margin-reads";

/**
 * The tax percentage inside the store's tax-inclusive prices (GET/PUT /v1/commerce/settings/tax-rate).
 * `taxRatePct` is the rate the margin checks use: the merchant's own (`setPct`) when set, else the one learned from orders (`learnedPct`).
 * ★NOT SET IS NOT ZERO: null means "no rate yet"; 0 is a real answer.
 */
export interface TaxRateView {
  taxInclusive: boolean | null;
  taxRatePct: number | null;
  source: "merchant" | "orders" | null;
  setPct: number | null;
  learnedPct: number | null;
}

export const TAX_RATE_KEY = "commerce-tax-rate";

export function useTaxRate() {
  const store = useActiveStore();
  const { isAuthenticated, org, business } = useAuth();
  return useQuery<TaxRateView>({
    queryKey: [TAX_RATE_KEY, org?._id ?? null, business?._id ?? null, store.merchantId ?? null],
    queryFn: () => api.get<TaxRateView>(store.path("/v1/commerce/settings/tax-rate")),
    enabled: isAuthenticated && !!org?._id,
    staleTime: 60_000,
    retry: false,
  });
}

interface TaxSave {
  taxRatePct: number | null;
  path: string;
  key: unknown[];
}

/**
 * Not optimistic. The api answers the saved view, which goes straight into the card. `null` clears the merchant's own rate.
 * ★THE STORE IS FIXED AT THE PRESS. The path and the cache key are snapshotted together when the button is pressed and travel with the request, because
 * react-query hands a running save the LATEST render's options: without the snapshot, a store switched mid-save would write store A's answer under store B's key.
 */
export function useSetTaxRate() {
  const store = useActiveStore();
  const qc = useQueryClient();
  const { org, business } = useAuth();
  const orgId = org?._id ?? null;
  const m = useMutation<TaxRateView, Error, TaxSave>({
    mutationFn: ({ taxRatePct, path }) => api.put<TaxRateView>(path, { taxRatePct }),
    onSuccess: (view, { key }) => {
      qc.setQueryData(key, view);
      return invalidateMarginReads(qc, orgId).then(() => undefined);
    },
  });
  const path = store.path("/v1/commerce/settings/tax-rate");
  const key = [TAX_RATE_KEY, orgId, business?._id ?? null, store.merchantId ?? null];
  return {
    isPending: m.isPending,
    isError: m.isError,
    error: m.error,
    mutate: (taxRatePct: number | null, opts?: Parameters<typeof m.mutate>[1]) => m.mutate({ taxRatePct, path, key }, opts),
  };
}
