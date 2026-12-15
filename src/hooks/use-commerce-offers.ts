"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { useActiveStore } from "@/providers/active-store-provider";
import { ACTIONS_KEY } from "@/hooks/use-commerce-actions";
import { offerPaths, type AddCodeInput, type ApproveOfferInput, type CampaignIdeasAnswer, type OffersData } from "@/lib/api/commerce-offers";

/**
 * Commerce > Offers (GET /v1/commerce/offers and its writes). ★EVERY KEY NAMES THE ORG, THE BUSINESS AND THE STORE: a single-store business sends no
 * `?merchantId=`, so without the business in the key two businesses of one org would share one cache entry and the old business's offers would show for the new.
 * The writes are never optimistic: a live offer is on the store or it is not, so the page moves only when the api has answered.
 */

export const OFFERS_KEY = "commerce-offers";
const RECS_KEY = "commerce-recommendations";
const SUMMARY_KEY = "commerce-summary";

function useOffersKey() {
  const store = useActiveStore();
  const { org, business } = useAuth();
  return [OFFERS_KEY, org?._id ?? null, business?._id ?? null, store.merchantId ?? null] as const;
}

export function useOffers() {
  const store = useActiveStore();
  const { isAuthenticated, org, business } = useAuth();
  const key = useOffersKey();
  return useQuery<OffersData>({
    queryKey: key,
    queryFn: () => api.get<OffersData>(store.path(offerPaths.list)),
    enabled: isAuthenticated && !!org?._id && !!business?._id,
    staleTime: 30_000,
    // A store-less business answers a 4xx; do not hammer it.
    retry: false,
  });
}

/** What every write refreshes: the offers, the commerce queue and its counts, and the actions ledger. Awaited, so a write settles after the page is fresh. */
function useRefreshAfterWrite() {
  const qc = useQueryClient();
  const { org, business } = useAuth();
  const orgId = org?._id ?? null;
  const businessId = business?._id ?? null;
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: [OFFERS_KEY, orgId, businessId] }),
      qc.invalidateQueries({ queryKey: [RECS_KEY, orgId] }),
      qc.invalidateQueries({ queryKey: [SUMMARY_KEY, orgId] }),
      qc.invalidateQueries({ queryKey: [ACTIONS_KEY, orgId] }),
    ]).then(() => undefined);
}

/** Approve a waiting idea as Automatic or With a code. The answer is the api's `{ approvalStatus, offer?, codeWriting, codes }`. */
export function useApproveOffer() {
  const store = useActiveStore();
  const refresh = useRefreshAfterWrite();
  return useMutation<unknown, Error, ApproveOfferInput>({
    mutationFn: ({ id, reach, codeChannels }) =>
      api.post(store.path(offerPaths.approve(id)), reach === "code" ? { reach, codeChannels } : { reach }),
    onSettled: refresh,
  });
}

/** Take an idea off the list ("Not now"): the commerce reject route, a safety action an editor may press. */
export function useDismissOfferIdea() {
  const store = useActiveStore();
  const refresh = useRefreshAfterWrite();
  return useMutation<unknown, Error, { id: string }>({
    mutationFn: ({ id }) => api.post(store.path(offerPaths.reject(id)), {}),
    onSettled: refresh,
  });
}

/** Stop a running offer: it ends and its discount comes off the store. */
export function useStopOffer() {
  const store = useActiveStore();
  const refresh = useRefreshAfterWrite();
  return useMutation<unknown, Error, { actionId: string }>({
    mutationFn: ({ actionId }) => api.post(store.path(offerPaths.stop(actionId)), {}),
    onSettled: refresh,
  });
}

/** Add ONE code, for another place, to a code offer. */
export function useAddOfferCode() {
  const store = useActiveStore();
  const refresh = useRefreshAfterWrite();
  return useMutation<unknown, Error, AddCodeInput>({
    mutationFn: ({ campaignId, channel, code, usageLimit }) =>
      api.post(store.path(offerPaths.addCode(campaignId)), { channel, ...(code ? { code } : {}), ...(usageLimit !== undefined ? { usageLimit } : {}) }),
    onSettled: refresh,
  });
}

/** "Get campaign ideas": one press asks the api for one set (one charge). Not optimistic; the lists refresh when it has answered, charged or not. */
export function useGetCampaignIdeas() {
  const store = useActiveStore();
  const refresh = useRefreshAfterWrite();
  return useMutation<CampaignIdeasAnswer, Error, void>({
    mutationFn: () => api.post<CampaignIdeasAnswer>(store.path(offerPaths.campaignIdeas), {}),
    onSettled: refresh,
  });
}
