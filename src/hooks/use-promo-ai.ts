"use client";

import { CARTS_ALL_KEY } from "@/lib/carts-all";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, newActionKey } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { useActiveStore } from "@/providers/active-store-provider";
import { WA_KEY } from "@/hooks/use-wa-marketing";
import type { LearningAnswer, PromoAudienceRule, PromoPreviewAnswer, SuggestionsAnswer, UsedAnswer } from "@/lib/promo-ai";

/**
 * The smart parts of Promo messages (`/v1/commerce/promo/*`, PROMOAI). Reads are keyed by org, business and the active store. A paid action (`use`, `more`) carries one idempotency key per press,
 * so a double press is one charge; a refusal charges nothing.
 */
const BASE = "/v1/commerce/promo";
export const PROMO_AI_KEY = "promo-ai";

function useScope() {
  const store = useActiveStore();
  const { isAuthenticated, org, business } = useAuth();
  return { store, enabled: isAuthenticated && !!org?._id && !!business?._id, key: [org?._id ?? null, business?._id ?? null, store.merchantId ?? null] as const };
}

export function usePromoSuggestions(active: boolean) {
  const { store, enabled, key } = useScope();
  return useQuery<SuggestionsAnswer>({ queryKey: [PROMO_AI_KEY, "suggestions", ...key], queryFn: () => api.get<SuggestionsAnswer>(store.path(`${BASE}/suggestions`)), enabled: enabled && active, retry: false, staleTime: 60_000 });
}

export function usePromoLearning(active: boolean) {
  const { store, enabled, key } = useScope();
  return useQuery<LearningAnswer>({ queryKey: [PROMO_AI_KEY, "learning", ...key], queryFn: () => api.get<LearningAnswer>(store.path(`${BASE}/learning`)), enabled: enabled && active, retry: false, staleTime: 5 * 60_000 });
}

/** The names of the store's collections for the "Bought from" picker. `synced` is false until the store's next catalogue sync has written them. */
export function usePromoCollections(active: boolean) {
  const { store, enabled, key } = useScope();
  return useQuery<{ collections: Array<{ id: string; title: string }>; synced: boolean }>({ queryKey: [PROMO_AI_KEY, "collections", ...key], queryFn: () => api.get(store.path(`${BASE}/collections`)), enabled: enabled && active, retry: false, staleTime: 5 * 60_000 });
}

export function useUseSuggestion() {
  const qc = useQueryClient();
  const { store } = useScope();
  return useMutation({
    mutationFn: (id: string) => api.post<UsedAnswer>(store.path(`${BASE}/suggestions/${encodeURIComponent(id)}/use`), {}, newActionKey()),
    onSettled: () => void qc.invalidateQueries({ queryKey: [PROMO_AI_KEY] }),
  });
}

export function useMoreIdeas() {
  const qc = useQueryClient();
  const { store } = useScope();
  return useMutation({
    mutationFn: () => api.post<{ added: number }>(store.path(`${BASE}/suggestions/more`), {}, newActionKey()),
    onSettled: () => void qc.invalidateQueries({ queryKey: [PROMO_AI_KEY] }),
  });
}

export function useDismissSuggestion() {
  const qc = useQueryClient();
  const { store } = useScope();
  return useMutation({
    mutationFn: (id: string) => api.post<{ dismissed: boolean }>(store.path(`${BASE}/suggestions/${encodeURIComponent(id)}/dismiss`), {}),
    onSuccess: () => void qc.invalidateQueries({ queryKey: [PROMO_AI_KEY] }),
  });
}

/** One read for the composer: reach and expected orders per group, who the limit leaves out, when shoppers read. Sends nothing, charges nothing. */
export function usePromoPreview() {
  const { store } = useScope();
  return useMutation({
    mutationFn: (args: { audiences: PromoAudienceRule[]; kind: string; sendAt: string | null }) => api.post<PromoPreviewAnswer>(store.path(`${BASE}/preview`), args),
  });
}

export function useSubmitStarters() {
  const qc = useQueryClient();
  const { store } = useScope();
  return useMutation({
    mutationFn: () => api.post<{ starters: Array<{ kind: string; name: string; state: string; error: string | null }> }>(store.path(`${BASE}/starters/submit`), {}),
    onSettled: () => void qc.invalidateQueries({ queryKey: [PROMO_AI_KEY] }),
  });
}

/** The two settings this page changes: the sending hours and the weekly suggestions switch. Both go through the existing settings save. */
export function useSavePromoSettings() {
  const qc = useQueryClient();
  const { store } = useScope();
  return useMutation({
    mutationFn: (patch: { sendWindow?: { startHour: number; endHour: number }; suggestions?: boolean }) => api.patch<unknown>(store.path("/v1/commerce/wa-marketing/settings"), patch),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: [PROMO_AI_KEY] });
      void qc.invalidateQueries({ queryKey: [WA_KEY] });
      // quiet hours move the next cart reminder
      void qc.invalidateQueries({ queryKey: [CARTS_ALL_KEY] });
    },
  });
}
