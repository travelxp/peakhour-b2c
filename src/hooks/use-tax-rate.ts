"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { useActiveStore } from "@/providers/active-store-provider";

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

/** Not optimistic. The api answers the saved view, which goes straight into the card. `null` clears the merchant's own rate. */
export function useSetTaxRate() {
  const store = useActiveStore();
  const qc = useQueryClient();
  const { org, business } = useAuth();
  const key = [TAX_RATE_KEY, org?._id ?? null, business?._id ?? null, store.merchantId ?? null];
  return useMutation<TaxRateView, Error, number | null>({
    mutationFn: (taxRatePct) => api.put<TaxRateView>(store.path("/v1/commerce/settings/tax-rate"), { taxRatePct }),
    onSuccess: (view) => {
      qc.setQueryData(key, view);
    },
  });
}
