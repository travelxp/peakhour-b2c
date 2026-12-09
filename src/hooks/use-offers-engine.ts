"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { useActiveStore } from "@/providers/active-store-provider";
import { PRICER_KEY, TESTS_KEY } from "@/hooks/use-commerce-pricer";
import { ACTIVITY_KEY } from "@/hooks/use-commerce-activity";

/**
 * The Offers Engine switch (GET/PUT /v1/commerce/settings/offers-engine). ABSENT = ON: the api answers "on" for a business that never chose.
 * `peaks: null` is "no price row" (show "price not set", never free); `peaks: 0` is free. The api unwraps to the view through the shared client.
 */
export interface OffersEngineTask {
  label: string;
  when: string;
  peaks: number | null;
}
export interface OffersEngineView {
  offersEngine: "on" | "off";
  offLine: string | null;
  tasks: OffersEngineTask[];
}

export const OFFERS_ENGINE_KEY = "commerce-offers-engine";

export function useOffersEngine() {
  const store = useActiveStore();
  const { isAuthenticated, org } = useAuth();
  return useQuery<OffersEngineView>({
    queryKey: [OFFERS_ENGINE_KEY, org?._id ?? null, store.merchantId ?? null],
    queryFn: () => api.get<OffersEngineView>(store.path("/v1/commerce/settings/offers-engine")),
    enabled: isAuthenticated && !!org?._id,
    staleTime: 60_000,
    retry: false,
  });
}

/** Not optimistic: the switch only moves once the api has saved it, so a failed save never leaves it showing the wrong state. */
export function useSetOffersEngine() {
  const store = useActiveStore();
  const qc = useQueryClient();
  const { org } = useAuth();
  return useMutation<OffersEngineView, Error, "on" | "off">({
    mutationFn: (value) => api.put<OffersEngineView>(store.path("/v1/commerce/settings/offers-engine"), { value }),
    onSuccess: () => {
      // by prefix, so no key captured at render is written to; the pricer, tests and activity read what the engine does, so they refetch too
      qc.invalidateQueries({ queryKey: [OFFERS_ENGINE_KEY, org?._id ?? null] });
      qc.invalidateQueries({ queryKey: [PRICER_KEY, org?._id ?? null] });
      qc.invalidateQueries({ queryKey: [TESTS_KEY, org?._id ?? null] });
      qc.invalidateQueries({ queryKey: [ACTIVITY_KEY, org?._id ?? null] });
    },
  });
}
