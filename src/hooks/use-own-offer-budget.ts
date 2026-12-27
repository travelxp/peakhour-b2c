"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { useActiveStore } from "@/providers/active-store-provider";
import { withStore } from "@/lib/commerce-store";
import { ACTIVITY_KEY } from "@/hooks/use-commerce-activity";

/** One offer holding money from the budget. */
export interface OfferBudgetShare {
  campaignId: string | null;
  recommendationId: string | null;
  title: string;
  /** null = what it has given couldn't be read (never 0); `keptMinor` is then its whole limit. */
  givenMinor: number | null;
  keptMinor: number;
  limitMinor: number | null;
  endsAt: string | null;
  holds: "running" | "waiting_to_start" | "approved";
  heldUntil: string | null;
  why: string;
}
/** total = given (30 days) + kept + free. Every figure is the api's; a null one is not known or couldn't be read, never 0. */
export interface OfferBudgetCardData {
  totalMinor: number | null;
  givenMinor: number | null;
  keptMinor: number | null;
  freeMinor: number | null;
  source: "own" | "suggested" | null;
  suggestedMinor: number | null;
  marginMinor: number | null;
  pct: number | null;
  offers: OfferBudgetShare[];
  unreadable: "read_failed" | "no_currency" | null;
  /** E3: already given plus kept, the least an own amount can be. Null = unreadable; absent on an older api. */
  minimumOwnMinor?: number | null;
}

/**
 * The offer budget (GET/PUT /v1/commerce/settings/offer-budget): the card's figures and the merchant's own amount. `always: true` = "My own amount" whatever the sales; without it the amount is used
 * only while the store has no paid orders. `inUse: null` = the api could not read the sales (never a guess). The currency is always the store's, set by the api.
 */
export interface OwnOfferBudgetView {
  ownOfferBudget: { amountMinor: number; currency: string; always?: boolean } | null;
  /** null = the store's currency is not known yet: no budget can be set. */
  storeCurrency: string | null;
  /** The api's own decimals for the store currency (null with it). */
  storeDecimals: number | null;
  inUse: boolean | null;
  helpLine: string;
  canEdit?: boolean;
  budget?: OfferBudgetCardData;
}

export const OWN_OFFER_BUDGET_KEY = "commerce-own-offer-budget";

export function useOwnOfferBudget() {
  const store = useActiveStore();
  const { isAuthenticated, org, business } = useAuth();
  return useQuery<OwnOfferBudgetView>({
    // ★the business is in the key: a single-store business sends no `?merchantId=`, so two businesses of one org would share one entry
    queryKey: [OWN_OFFER_BUDGET_KEY, org?._id ?? null, store.merchantId ?? null, business?._id ?? null],
    queryFn: () => api.get<OwnOfferBudgetView>(store.path("/v1/commerce/settings/offer-budget")),
    enabled: isAuthenticated && !!org?._id,
    staleTime: 60_000,
    retry: false,
  });
}

interface SaveVars { amountMinor: number | null; merchantId: string | null; orgId: string | null; businessId: string | null }

/**
 * `null` clears it. Not optimistic: the field only changes once the api has saved. Free (no Peaks).
 * The store is captured when Save is pressed and used for BOTH the path and the cache key, so a store switch mid-save cannot write one
 * store's answer into another store's cache.
 */
export function useSetOwnOfferBudget() {
  const store = useActiveStore();
  const qc = useQueryClient();
  const { org, business } = useAuth();
  const orgId = org?._id ?? null;
  const businessId = business?._id ?? null;
  const m = useMutation<OwnOfferBudgetView, Error, SaveVars>({
    mutationFn: ({ amountMinor, merchantId }) =>
      // ★an own amount is saved as "My own amount" (`always`); null goes back to Peakhour's suggestion
      api.put<OwnOfferBudgetView>(withStore("/v1/commerce/settings/offer-budget", merchantId ?? undefined), amountMinor === null ? { amountMinor } : { amountMinor, always: true }),
    onSuccess: (view, { merchantId, orgId: savedOrg, businessId: savedBusiness }) => {
      qc.setQueryData([OWN_OFFER_BUDGET_KEY, savedOrg, merchantId, savedBusiness], view);
      return qc.invalidateQueries({ queryKey: [ACTIVITY_KEY, savedOrg] }).then(() => undefined);
    },
  });
  const { mutate, mutateAsync } = m;
  return {
    ...m,
    mutate: (amountMinor: number | null) => mutate({ amountMinor, merchantId: store.merchantId ?? null, orgId, businessId }),
    mutateAsync: (amountMinor: number | null) => mutateAsync({ amountMinor, merchantId: store.merchantId ?? null, orgId, businessId }),
  };
}
