"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { useActiveStore } from "@/providers/active-store-provider";
import { ACTIVITY_KEY } from "@/hooks/use-commerce-activity";

/**
 * The merchant's own offer budget (GET/PUT /v1/commerce/settings/offer-budget). Used by the api only while the store has no paid orders in the
 * last 30 days. `inUse: null` = the api could not read the sales (never a guess). The currency is always the store's, set by the api.
 */
export interface OwnOfferBudgetView {
  ownOfferBudget: { amountMinor: number; currency: string } | null;
  storeCurrency: string;
  inUse: boolean | null;
  helpLine: string;
}

export const OWN_OFFER_BUDGET_KEY = "commerce-own-offer-budget";

export function useOwnOfferBudget() {
  const store = useActiveStore();
  const { isAuthenticated, org } = useAuth();
  return useQuery<OwnOfferBudgetView>({
    queryKey: [OWN_OFFER_BUDGET_KEY, org?._id ?? null, store.merchantId ?? null],
    queryFn: () => api.get<OwnOfferBudgetView>(store.path("/v1/commerce/settings/offer-budget")),
    enabled: isAuthenticated && !!org?._id,
    staleTime: 60_000,
    retry: false,
  });
}

/** `null` clears it. Not optimistic: the field only changes once the api has saved. Free (no Peaks). */
export function useSetOwnOfferBudget() {
  const store = useActiveStore();
  const qc = useQueryClient();
  const { org } = useAuth();
  const orgId = org?._id ?? null;
  const key = [OWN_OFFER_BUDGET_KEY, orgId, store.merchantId ?? null];
  return useMutation<OwnOfferBudgetView, Error, number | null>({
    mutationFn: (amountMinor) => api.put<OwnOfferBudgetView>(store.path("/v1/commerce/settings/offer-budget"), { amountMinor }),
    onSuccess: (view) => {
      qc.setQueryData(key, view);
      return qc.invalidateQueries({ queryKey: [ACTIVITY_KEY, orgId] }).then(() => undefined);
    },
  });
}
