"use client";

import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { useActiveStore } from "@/providers/active-store-provider";
import type { DryRun } from "@/lib/carts-ac";
import type { Audience, Broadcast, CartOptions, CartPage, CartPreview, Preview, WaOverview, WaSettings, WaTemplate } from "@/lib/wa-marketing";

/**
 * WhatsApp cart recovery and broadcasts (`/v1/commerce/wa-marketing/*`, lane I3d). Every figure comes from the api; the same
 * endpoints back the Shopify admin app. Reads are keyed by the active store, so a two-store business never shows one store's
 * numbers under the other's name.
 */

const BASE = "/v1/commerce/wa-marketing";
export const WA_KEY = "wa-marketing";

function useScope() {
  const store = useActiveStore();
  const { isAuthenticated, org, business } = useAuth();
  return { store, enabled: isAuthenticated && !!org?._id && !!business?._id, key: [org?._id ?? null, business?._id ?? null, store.merchantId ?? null] as const };
}

/** `days` (7, 14, 30, 60 or 90) is the funnel's window; left out, the api answers 30. */
export function useWaOverview(days?: 7 | 14 | 30 | 60 | 90) {
  const { store, enabled, key } = useScope();
  return useQuery<WaOverview>({ queryKey: [WA_KEY, "overview", ...key, days ?? null], queryFn: () => api.get<WaOverview>(store.path(`${BASE}/overview${days ? `?days=${days}` : ""}`)), enabled, retry: false });
}

/** CM-CARTS: the store's carts, one row each, newest first; "Show more" asks for the next page with the cursor the api gave. */
export function useCartList(w?: { from: string; to: string }) {
  const { store, enabled, key } = useScope();
  return useInfiniteQuery<CartPage, Error, { pages: CartPage[] }, readonly unknown[], string | null>({
    queryKey: [WA_KEY, "carts", w?.from ?? null, w?.to ?? null, ...key],
    queryFn: ({ pageParam }) => {
      // CARTS: the page's window, cut by the api at the STORE's midnight
      const q = [...(w ? [`from=${w.from}`, `to=${w.to}`] : []), ...(pageParam ? [`cursor=${encodeURIComponent(pageParam)}`] : [])].join("&");
      return api.get<CartPage>(store.path(`${BASE}/carts${q ? `?${q}` : ""}`));
    },
    initialPageParam: null,
    getNextPageParam: (last) => last.nextCursor,
    enabled,
    retry: false,
  });
}

/** CM-CARTS: the cart reminder message with sample values (read-only). */
export function useCartPreview() {
  const { store, enabled, key } = useScope();
  return useQuery<CartPreview>({ queryKey: [WA_KEY, "cart-preview", ...key], queryFn: async () => (await api.get<{ preview: CartPreview }>(store.path(`${BASE}/carts/preview`))).preview, enabled, retry: false });
}

/** CARTS: the offers a second reminder could carry, the one chosen, and whether the store's time zone is known (the quiet hours need it). */
export function useCartOptions() {
  const { store, enabled, key } = useScope();
  return useQuery<CartOptions>({ queryKey: [WA_KEY, "cart-options", ...key], queryFn: () => api.get<CartOptions>(store.path(`${BASE}/carts/options`)), enabled, retry: false });
}

export function useBroadcasts() {
  const { store, enabled, key } = useScope();
  return useQuery<Broadcast[]>({
    queryKey: [WA_KEY, "broadcasts", ...key],
    queryFn: async () => (await api.get<{ broadcasts: Broadcast[] }>(store.path(`${BASE}/broadcasts`))).broadcasts,
    enabled,
    retry: false,
    // a broadcast in progress moves on its own: refresh while one is
    refetchInterval: (q) => ((q.state.data ?? []).some((b) => b.status === "scheduled" || b.status === "sending") ? 15_000 : false),
  });
}

export function useWaTemplates(active: boolean) {
  const { store, enabled, key } = useScope();
  return useQuery<{ templates: WaTemplate[]; error?: string }>({
    queryKey: [WA_KEY, "templates", ...key],
    queryFn: () => api.get(store.path(`${BASE}/broadcasts/templates`)),
    enabled: enabled && active,
    retry: false,
  });
}

export function useWaProducts(q: string, active: boolean) {
  const { store, enabled, key } = useScope();
  return useQuery<Array<{ sourceProductId: string; title: string }>>({
    queryKey: [WA_KEY, "products", q, ...key],
    queryFn: async () => (await api.get<{ products: Array<{ sourceProductId: string; title: string }> }>(store.path(`${BASE}/products?q=${encodeURIComponent(q)}`))).products,
    enabled: enabled && active,
    retry: false,
    placeholderData: keepPreviousData,
  });
}

export interface BroadcastDraft {
  name: string;
  templateName: string;
  language: string;
  bodyParams: string[];
  audience: Audience;
  scheduledFor: string | null;
  /** PROMOAI: what produced the promo (a suggestion's kind and angle, and the hour it goes), so the learning card can compare. */
  promo?: { suggestionId?: string; kind: string; angle: string; sendHour: number };
  /** PROMOAI: also send, later, to shoppers the limit or a cart reminder leaves out now. */
  sendLater?: boolean;
  /** PROMOAI: the offer a promo is about; the create checks that it is live. */
  offerCampaignId?: string;
}

/** A PATCH holds only what changed, so each group may be partial (the api merges it). */
export type WaSettingsPatch = { cartRecovery?: Partial<WaSettings["cartRecovery"]>; broadcasts?: Partial<WaSettings["broadcasts"]>; cartButton?: { enabled: boolean }; frequencyCap?: Partial<WaSettings["frequencyCap"]> };

export function useSaveWaSettings() {
  const qc = useQueryClient();
  const { store } = useScope();
  return useMutation({
    mutationFn: (patch: WaSettingsPatch) => api.patch<{ settings: WaSettings }>(store.path(`${BASE}/settings`), patch),
    onSuccess: () => void qc.invalidateQueries({ queryKey: [WA_KEY] }),
  });
}

export function usePreviewBroadcast() {
  const { store } = useScope();
  return useMutation({ mutationFn: async (draft: BroadcastDraft) => (await api.post<{ preview: Preview }>(store.path(`${BASE}/broadcasts/preview`), draft)).preview });
}

export function useCreateBroadcast() {
  const qc = useQueryClient();
  const { store } = useScope();
  return useMutation({
    // `draftId`: the saved draft this promo was written from. The api removes it in the same call, so a second sendable copy never stays behind.
    mutationFn: (args: { draft: BroadcastDraft; expectedAudienceSize: number; draftId?: string }) =>
      api.post<{ id: string; audienceSize: number; duplicate: boolean; draftRemoved?: boolean }>(store.path(`${BASE}/broadcasts`), { ...args.draft, confirm: true, expectedAudienceSize: args.expectedAudienceSize, ...(args.draftId ? { draftId: args.draftId } : {}) }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: [WA_KEY] });
      // the drafts list lives under the Commerce console's key (use-commerce-console CONSOLE_KEY)
      void qc.invalidateQueries({ queryKey: ["commerce-console", "drafts"] });
    },
  });
}

export function useCancelBroadcast() {
  const qc = useQueryClient();
  const { store } = useScope();
  return useMutation({
    mutationFn: (id: string) => api.post<{ cancelled: boolean }>(store.path(`${BASE}/broadcasts/${id}/cancel`)),
    onSuccess: () => void qc.invalidateQueries({ queryKey: [WA_KEY] }),
  });
}

/**
 * AC-TEST: the last 20 Shopify checkouts and what Peakhour would do with each. Read-only: nothing is written, nothing is sent. Not refetched on focus: it is a read of Shopify.
 * An older api answers 404; the card then says it could not be read (with Retry).
 */
export function useCartDryRun(active: boolean) {
  const { store, enabled, key } = useScope();
  return useQuery<DryRun>({ queryKey: [WA_KEY, "cart-dry-run", ...key], queryFn: () => api.get<DryRun>(store.path(`${BASE}/carts/dry-run`)), enabled: enabled && active, retry: false, refetchOnWindowFocus: false });
}

/** AC-TEST: sends the approved cart message to the signed-in person's own phone (the api reads it from their profile; no number is sent from here). Asks nothing first. */
export function useSendCartTest() {
  const qc = useQueryClient();
  const { store } = useScope();
  return useMutation({
    mutationFn: () => api.post<{ sentAt: string; status: "sent" }>(store.path(`${BASE}/carts/test`)),
    // the status carries the last test: refetch it so "Sent at ... to •••" and step 4 follow
    onSuccess: () => void qc.invalidateQueries({ queryKey: [WA_KEY, "overview"] }),
  });
}
