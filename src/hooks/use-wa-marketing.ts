"use client";

import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { useActiveStore } from "@/providers/active-store-provider";
import { TEST_POLL_EVERY_MS, testPollNext, type DryRun } from "@/lib/carts-ac";
import { WA_KEY } from "@/lib/wa-marketing-key";
import type { Audience, Broadcast, CartOptions, CartPage, CartPreview, Preview, WaOverview, WaSettings, WaTemplate } from "@/lib/wa-marketing";
import { CARTS_ALL_KEY } from "@/lib/carts-all";

/**
 * WhatsApp cart recovery and broadcasts (`/v1/commerce/wa-marketing/*`, lane I3d). Every figure comes from the api; the same
 * endpoints back the Shopify admin app. Reads are keyed by the active store, so a two-store business never shows one store's
 * numbers under the other's name.
 */

const BASE = "/v1/commerce/wa-marketing";

function useScope() {
  const store = useActiveStore();
  const { isAuthenticated, org, business } = useAuth();
  return { store, enabled: isAuthenticated && !!org?._id && !!business?._id, key: [org?._id ?? null, business?._id ?? null, store.merchantId ?? null] as const };
}

/**
 * The status: settings, readiness, setup facts. ★ ONE FIXED KEY (review round 2): changing the page's window must never put this read back to "pending", because the page then unmounts the settings form and the merchant's unsaved edits go with it.
 * The funnel for another window is its own read: `useWaFunnel`.
 */
export function useWaOverview() {
  const { store, enabled, key } = useScope();
  const qc = useQueryClient();
  return useQuery<WaOverview>({ queryKey: [WA_KEY, "overview", ...key], queryFn: () => api.get<WaOverview>(store.path(`${BASE}/overview`)), enabled, retry: false, refetchInterval: (q) => testPollInterval(qc, key, q.state.data) });
}

/** The funnel for the page's window (`days` is 7, 14, 30, 60 or 90; left out, the api answers 30). A window change keeps the last answer on screen (labelled with its own window) while the new one loads. */
export function useWaFunnel(days: 7 | 14 | 30 | 60 | 90) {
  const { store, enabled, key } = useScope();
  return useQuery<WaOverview>({ queryKey: [WA_KEY, "funnel", ...key, days], queryFn: () => api.get<WaOverview>(store.path(`${BASE}/overview?days=${days}`)), enabled, retry: false, placeholderData: keepPreviousData });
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

/** ★ Everything under the wa-marketing key except the dry run: it reads Shopify, so a save refetches it only when the change can alter what its card shows (`invalidateAfterSave`, review 2026-12-25). */
export const isDryRunKey = (queryKey: readonly unknown[]): boolean => queryKey[0] === WA_KEY && queryKey[1] === "cart-dry-run";
export function invalidateWa(qc: QueryClient) {
  // the Abandoned carts list says when the next reminder goes, so it is read again too
  void qc.invalidateQueries({ queryKey: [CARTS_ALL_KEY] });
  return qc.invalidateQueries({ queryKey: [WA_KEY], predicate: (q) => !isDryRunKey(q.queryKey) });
}

/**
 * ★ Review 2026-12-25: any cart reminder change (on or off, the hours, the delay, the second reminder: `dueStep` reads them all) or message limit change can alter a verdict, so each refetches the dry run. Only broadcasts and the cart button cannot.
 */
export function changesDryRun(patch: WaSettingsPatch): boolean {
  return !!patch.cartRecovery || !!patch.frequencyCap;
}

/** "Check again" on Set up reads the dry run again too (every blocker and the stop show there), while its card is on screen. */
export function recheckDryRun(qc: QueryClient) {
  return qc.invalidateQueries({ queryKey: [WA_KEY, "cart-dry-run"], refetchType: "active" });
}

/** After a settings save: the status and funnel refetch; the dry run only when the change can alter it, and only while its card is on screen (`refetchType: "active"`). */
export function invalidateAfterSave(qc: QueryClient, patch: WaSettingsPatch) {
  void invalidateWa(qc);
  if (changesDryRun(patch)) void recheckDryRun(qc);
}

/** ★ Review 2026-12-26: a cart button switch that WAS saved stays where the merchant put it even when the refetch after the save fails: the page keeps its last answer then, and that answer must hold what was saved, not the value before it. */
export function keepSavedButton(qc: QueryClient, key: readonly unknown[], enabled: boolean) {
  qc.setQueryData<WaOverview>([WA_KEY, "overview", ...key], (d) => (d?.recovery?.cartButton ? { ...d, recovery: { ...d.recovery, cartButton: { ...d.recovery.cartButton, enabled } } } : d));
}

export function useSaveWaSettings() {
  const qc = useQueryClient();
  const { store, key } = useScope();
  return useMutation({
    mutationFn: (patch: WaSettingsPatch) => api.patch<{ settings: WaSettings }>(store.path(`${BASE}/settings`), patch),
    // the store the save STARTED in: a store switch while it is in flight must not mark the new store's button
    onMutate: () => ({ key }),
    onSuccess: (_d, patch, started) => {
      if (patch.cartButton) keepSavedButton(qc, started.key, patch.cartButton.enabled);
      invalidateAfterSave(qc, patch);
    },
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
      void invalidateWa(qc);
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
    onSuccess: () => void invalidateWa(qc),
  });
}

/**
 * AC-TEST: the last 20 Shopify checkouts and what Peakhour would do with each. Read-only: nothing is written, nothing is sent. Not refetched on focus. It is refetched when a saved reminder setting could change a verdict (`useSaveWaSettings`), and only while its card is on screen.
 * An api that has no such route answers the router's own "Route not found" 404: the card is then not drawn (`isAbsentRead`). Any other failure shows the error with Retry.
 */
export function useCartDryRun(active: boolean) {
  const { store, enabled, key } = useScope();
  return useQuery<DryRun>({ queryKey: [WA_KEY, "cart-dry-run", ...key], queryFn: () => api.get<DryRun>(store.path(`${BASE}/carts/dry-run`)), enabled: enabled && active, retry: false, refetchOnWindowFocus: false });
}

/**
 * ★ Waiting for a test's delivery status (round 6, 2026-12-25). The module-level timer this replaces could write one business's status under another's key, and an old read over just-saved settings. It is react-query's own polling now:
 * the overview query's `refetchInterval` asks this function, and it answers 5 s only while a confirmed send is waiting for ITS status, for at most 2 minutes, and never while the tab is in the background (react-query does not poll a hidden tab).
 * The wait is a record in the cache under THIS store's key, so another store never reads it; unmounting the page, a scope change, a cancelled read and an invalidation are all react-query's own business.
 */
export const testWaitKey = (key: readonly unknown[]) => [WA_KEY, "test-wait", ...key] as const;
export function testPollInterval(qc: QueryClient, key: readonly unknown[], data: WaOverview | undefined, now: number = Date.now()): number | false {
  const wait = qc.getQueryData<{ sentAt: string; startedAt: number }>(testWaitKey(key));
  if (!wait) return false;
  const next = testPollNext({ test: data?.recovery?.test, sentAt: wait.sentAt, startedAt: wait.startedAt, now, hidden: false });
  if (next === "stop") {
    qc.removeQueries({ queryKey: testWaitKey(key), exact: true });
    return false;
  }
  return TEST_POLL_EVERY_MS;
}

/** AC-TEST: sends the approved cart message to the signed-in person's own phone (the api reads it from their profile; no number is sent from here). Asks nothing first. */
export function useSendCartTest() {
  const qc = useQueryClient();
  const { store, key } = useScope();
  return useMutation({
    mutationFn: () => api.post<{ sentAt: string; status: "sent" | "failed" }>(store.path(`${BASE}/carts/test`)),
    // ★ the store the send STARTED in (round 7, 2026-12-25): a store switch while the POST is in flight must not write the wait record, or refetch, under the new store
    onMutate: () => ({ key }),
    // the status carries the last test: refetch it so "Sent at ... to •••" and step 4 follow
    onSuccess: (r, _v, ctx) => {
      // the page's overview query polls while this record is there (`testPollInterval`)
      if (r.status === "sent") qc.setQueryData(testWaitKey(ctx?.key ?? key), { sentAt: r.sentAt, startedAt: Date.now() });
    },
    // onSettled, not onSuccess: a refused send (SEND_REJECTED) is an error, but the api records it as a failed test, and the status must show it (an unknown outcome records nothing)
    onSettled: (_d, _e, _v, ctx) => void qc.invalidateQueries({ queryKey: [WA_KEY, "overview", ...(ctx?.key ?? key)] }),
  });
}
