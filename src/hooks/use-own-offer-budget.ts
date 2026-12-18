"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { useActiveStore } from "@/providers/active-store-provider";
import { withStore } from "@/lib/commerce-store";
import { ACTIVITY_KEY } from "@/hooks/use-commerce-activity";

/**
 * The merchant's own offer budget (GET/PUT /v1/commerce/settings/offer-budget). Used by the api only while the store has no paid orders in the
 * last 30 days. `inUse: null` = the api could not read the sales (never a guess). The currency is always the store's, set by the api.
 */
export interface OwnOfferBudgetView {
  ownOfferBudget: { amountMinor: number; currency: string } | null;
  /** null = the store's currency is not known yet: no budget can be set. */
  storeCurrency: string | null;
  /** The api's own decimals for the store currency (null with it). */
  storeDecimals: number | null;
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

interface SaveVars { amountMinor: number | null; merchantId: string | null; orgId: string | null }

/**
 * `null` clears it. Not optimistic: the field only changes once the api has saved. Free (no Peaks).
 * The store is captured when Save is pressed and used for BOTH the path and the cache key, so a store switch mid-save cannot write one
 * store's answer into another store's cache.
 */
export function useSetOwnOfferBudget() {
  const store = useActiveStore();
  const qc = useQueryClient();
  const { org } = useAuth();
  const orgId = org?._id ?? null;
  const m = useMutation<OwnOfferBudgetView, Error, SaveVars>({
    mutationFn: ({ amountMinor, merchantId }) =>
      api.put<OwnOfferBudgetView>(withStore("/v1/commerce/settings/offer-budget", merchantId ?? undefined), { amountMinor }),
    onSuccess: (view, { merchantId, orgId: savedOrg }) => {
      qc.setQueryData([OWN_OFFER_BUDGET_KEY, savedOrg, merchantId], view);
      return qc.invalidateQueries({ queryKey: [ACTIVITY_KEY, savedOrg] }).then(() => undefined);
    },
  });
  const { mutate, mutateAsync } = m;
  return {
    ...m,
    mutate: (amountMinor: number | null) => mutate({ amountMinor, merchantId: store.merchantId ?? null, orgId }),
    mutateAsync: (amountMinor: number | null) => mutateAsync({ amountMinor, merchantId: store.merchantId ?? null, orgId }),
  };
}
