"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, newActionKey } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { useActiveStore } from "@/providers/active-store-provider";
import type { ConsoleWindow } from "@/components/console/window";
import {
  consolePaths,
  type AssistantOutcomes,
  type CartsDetail,
  type LeftToConfirm,
  type PromoDraft,
  type ReviewsWindow,
  type SalesWindow,
  type VendorTerm,
} from "@/lib/api/commerce-console";
import type { AssistantWhere } from "@/lib/assistant-where";
import { useRefreshKnowledge } from "@/hooks/use-refresh-knowledge";

/**
 * Hooks over the Commerce Console's phase-3 endpoints (adapter: `@/lib/api/commerce-console`). Each read is keyed by org, business and the active store,
 * so a two-store business never shows one store's numbers under the other's name. Reads do not retry a 4xx (a store that is not connected stays so).
 */

function useScope() {
  const store = useActiveStore();
  const { isAuthenticated, org, business } = useAuth();
  return { store, enabled: isAuthenticated && !!org?._id && !!business?._id, key: [org?._id ?? null, business?._id ?? null, store.merchantId ?? null] as const };
}

const READ = { staleTime: 5 * 60_000, retry: false } as const;
export const CONSOLE_KEY = "commerce-console";

export function useSalesWindow(w: Pick<ConsoleWindow, "from" | "to">) {
  const { store, enabled, key } = useScope();
  return useQuery<SalesWindow>({ queryKey: [CONSOLE_KEY, "sales", w.from, w.to, ...key], queryFn: () => api.get<SalesWindow>(store.path(consolePaths.salesWindow(w))), enabled, ...READ });
}

export function useReviewsWindow(w: Pick<ConsoleWindow, "from" | "to">) {
  const { store, enabled, key } = useScope();
  return useQuery<ReviewsWindow>({ queryKey: [CONSOLE_KEY, "reviews", w.from, w.to, ...key], queryFn: () => api.get<ReviewsWindow>(store.path(consolePaths.reviewsWindow(w))), enabled, ...READ });
}

/** ★NOTHING IS READ UNTIL THE BUSINESS'S ZONE IS KNOWN: the days are cut in it. */
export function useCartsDetail(w: Pick<ConsoleWindow, "from" | "to">, zone: string | null) {
  const { store, enabled, key } = useScope();
  return useQuery<CartsDetail>({ queryKey: [CONSOLE_KEY, "carts", w.from, w.to, zone, ...key], queryFn: () => api.get<CartsDetail>(store.path(consolePaths.cartsDetail(w, zone!))), enabled: enabled && !!zone, ...READ });
}

export function useAssistantOutcomes(days: 7 | 28 | 30) {
  const { store, enabled, key } = useScope();
  return useQuery<AssistantOutcomes>({ queryKey: [CONSOLE_KEY, "assistant", days, ...key], queryFn: () => api.get<AssistantOutcomes>(store.path(consolePaths.assistantOutcomes(days))), enabled, ...READ });
}

/** The chats behind the "Left to confirm" tile: ONE list for the tile and the tab (`GET /commerce/assistant/left-to-confirm`), a page of it from `offset`. */
export function useLeftToConfirm(days: 7 | 28 | 30, offset = 0) {
  const { store, enabled, key } = useScope();
  return useQuery<LeftToConfirm>({ queryKey: [CONSOLE_KEY, "left-to-confirm", days, offset, ...key], queryFn: () => api.get<LeftToConfirm>(store.path(consolePaths.assistantLeftToConfirm(days, offset))), enabled, staleTime: 60_000, retry: false });
}

/** "Not now" on a chat: kept on the chat (the request it raised closes only when every chat linked to it is set aside). Refreshes what every other knowledge mutation refreshes. */
export function useSetChatAside() {
  const { store } = useScope();
  const refresh = useRefreshKnowledge();
  return useMutation({
    mutationFn: (threadId: string) => api.post<{ state: string; requestClosed?: boolean }>(store.path(consolePaths.assistantChatSetAside), { threadId }),
    onSuccess: refresh,
  });
}

/** "Add an answer" on a chat: writes the entry and marks the chat answered. Refreshes what every other knowledge mutation refreshes (entries, requests, suggestions, findings, Insights, this list). */
export function useAnswerChat() {
  const { store } = useScope();
  const refresh = useRefreshKnowledge();
  return useMutation({
    mutationFn: ({ threadId, content }: { threadId: string; content: string }) => api.post<{ entry: unknown }>(store.path(consolePaths.assistantChatAnswer), { threadId, content }),
    onSuccess: refresh,
  });
}

/** Where the assistant is on: the api's one status plus the theme links (`GET /commerce/assistant/where`). */
export function useAssistantWhere() {
  const { store, enabled, key } = useScope();
  // only for a business with a connected store: the api answers 400 "No active store" otherwise, and the page would read that as a failed read
  return useQuery<AssistantWhere>({ queryKey: [CONSOLE_KEY, "assistant-where", ...key], queryFn: () => api.get<AssistantWhere>(store.path(consolePaths.assistantWhere)), enabled: enabled && store.store !== null, staleTime: 60_000, retry: false });
}

/**
 * The store chat's two switches. ★NOT OPTIMISTIC: a switch moves only once the api has answered (adding to the online store publishes to Shopify and can be refused);
 * the card reads the status again once it settles.
 */
export function useSetStoreChat() {
  const { store } = useScope();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: { live?: boolean; membersOnly?: boolean }) => api.patch<{ live?: boolean; assistantMembersOnly?: boolean }>(store.path(consolePaths.assistantStoreChat), patch),
    onSettled: () => void qc.invalidateQueries({ queryKey: [CONSOLE_KEY, "assistant-where"] }),
  });
}

export function useResync() {
  const { store } = useScope();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<{ queued: boolean; syncedAt: string | null }>(store.path(consolePaths.resync), {}),
    onSuccess: () => void qc.invalidateQueries({ queryKey: [CONSOLE_KEY] }),
  });
}

export function useSyncStatus(poll: boolean) {
  const { store, enabled, key } = useScope();
  return useQuery<{ syncedAt: string | null; failedAt: string | null; failReason: string | null }>({
    queryKey: [CONSOLE_KEY, "sync", ...key],
    queryFn: () => api.get(store.path(consolePaths.syncStatus)),
    enabled,
    retry: false,
    refetchInterval: poll ? 5000 : false,
  });
}

// -- Fix listing (the seo-fix engine on the signed-in door) --------------------------------------------------------

export interface ListingQuote {
  targets?: Array<{ target: { kind: string; ref: string }; status: string; peaks?: number }>;
  totalPeaks?: number;
  peaks?: number;
  [k: string]: unknown;
}
export interface ListingDraftItem {
  field: "seo_title" | "seo_description" | "description" | "image_alt" | "category";
  imageId?: string;
  value: string;
  /** What the store says now for this field (the api sends it for titles, descriptions and photo text); null when it is empty. */
  current?: string | null;
  label?: string;
  note?: string;
}
export interface ListingDraft {
  target: { kind: string; ref: string };
  items?: ListingDraftItem[];
  gaps?: string[];
  /** The boxes to fill when a description was wanted and could not be written (material, size, ...). Absent when none are needed. */
  needs?: Array<{ id: string; label: string; hint: string }>;
  status?: string;
  /** Some text arrived and another part could not run: asking again tries only what is missing. */
  partFailed?: boolean;
  peaks?: number;
  [k: string]: unknown;
}

/** What a fix writes: "seo" (the search title and description) and "details" (the description, photo text and category). The caller names the parts, so a button that says "Fix description" does not also write the search text. */
export type ListingParts = Array<"seo" | "details">;
export function useListingQuote() {
  const { store } = useScope();
  return useMutation({ mutationFn: ({ ref, parts }: { ref: string; parts: ListingParts }) => api.post<ListingQuote>(store.path(consolePaths.listingQuote), { targets: [{ kind: "product", ref, parts }] }) });
}
export function useListingDraft() {
  const { store } = useScope();
  return useMutation({
    // The api names the suggested text `proposed` (and the store's text `current`); the editor and apply call it `value`.
    // `facts`: what the owner typed into the boxes (material, size, ...); the api writes the description from them and from nothing it was not told.
    mutationFn: async ({ ref, parts, facts }: { ref: string; parts: ListingParts; facts?: Record<string, string> }) =>
      (await api.post<{ drafts: ListingDraft[] }>(store.path(consolePaths.listingDrafts), { targets: [{ kind: "product", ref, parts, ...(facts && Object.keys(facts).length > 0 ? { facts } : {}) }] })).drafts.map((d) => ({
        ...d,
        items: d.items?.map((i) => ({ ...i, value: (i as { proposed?: string }).proposed ?? i.value })),
      })),
  });
}
export function useListingApply() {
  const { store } = useScope();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (args: { ref: string; items: ListingDraftItem[] }) =>
      api.post<{ batchId: string; results: Array<{ status?: string; reason?: string; [k: string]: unknown }> }>(store.path(consolePaths.listingApply), {
        items: args.items.map((i) => ({ target: { kind: "product", ref: args.ref }, field: i.field, ...(i.imageId ? { imageId: i.imageId } : {}), value: i.value })),
      }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["commerce-catalog"] }),
  });
}
export function useListingUndo() {
  const { store } = useScope();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (batchId: string) => api.post(store.path(consolePaths.listingUndo), { batchId }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["commerce-catalog"] }),
  });
}

// -- Stock: vendor lead time -----------------------------------------------------------------------------------------

export function useSaveVendorTerms() {
  const { store } = useScope();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (args: { vendor: string; terms: { leadTimeDays: number; coverDays: number } | null }) => api.put<{ terms: VendorTerm }>(store.path(consolePaths.vendorTerms), args),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["commerce-replenisher"] }),
  });
}

// -- Pricing --------------------------------------------------------------------------------------------------------

const PRICER_KEYS = ["commerce-pricer", "commerce-pricer-tests", "commerce-activity"];

export function useStopTest() {
  const { store } = useScope();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (campaignId: string) => api.post<{ stopped: boolean }>(store.path(consolePaths.stopTest(campaignId)), {}),
    onSettled: () => PRICER_KEYS.forEach((k) => void qc.invalidateQueries({ queryKey: [k] })),
  });
}

export function useSkipSuggestion() {
  const { store } = useScope();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (sourceProductId: string) => api.post<{ skipped: boolean }>(store.path(consolePaths.skip), { sourceProductId }),
    onSuccess: () => PRICER_KEYS.forEach((k) => void qc.invalidateQueries({ queryKey: [k] })),
  });
}

// -- Stock: "Not now" on a restock suggestion (kept for 30 days) ---------------------------------------------------------

export interface StockNotNow {
  days: number;
  items: Array<{ sourceProductId: string; until: string }>;
}

export function useStockNotNow() {
  const { store, enabled, key } = useScope();
  return useQuery<StockNotNow>({ queryKey: [CONSOLE_KEY, "stock-not-now", ...key], queryFn: () => api.get<StockNotNow>(store.path(consolePaths.stockNotNow)), enabled, staleTime: 60_000, retry: false });
}

/** Set a product aside (`undo: false`) or bring it back (`undo: true`). */
export function useSetStockNotNow() {
  const { store } = useScope();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (args: { sourceProductId: string; undo?: boolean }) =>
      api.post<unknown>(store.path(args.undo ? consolePaths.stockNotNowUndo : consolePaths.stockNotNow), { sourceProductId: args.sourceProductId }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: [CONSOLE_KEY, "stock-not-now"] }),
  });
}

// -- Reviews --------------------------------------------------------------------------------------------------------

export function usePublishReply() {
  const { store } = useScope();
  const qc = useQueryClient();
  // `reply` is the text as edited on the page, so the api reads what would go out; `confirmPromises` is the merchant's "I allow this".
  return useMutation({
    mutationFn: (args: { reviewId: string; reply?: string; confirmPromises?: boolean }) =>
      api.post<{ status?: string; note?: string }>(store.path(consolePaths.reviewPublish(args.reviewId)), { ...(args.reply ? { reply: args.reply } : {}), ...(args.confirmPromises ? { confirmPromises: true } : {}) }),
    // Read again after every answer, a refusal too: a posted reply must show as published, and "already replied" means the page was out of date.
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ["commerce-reputation-summary"] });
      void qc.invalidateQueries({ queryKey: ["commerce-reputation-list"] });
      void qc.invalidateQueries({ queryKey: [CONSOLE_KEY, "reviews"] });
    },
  });
}

export function useReviewDone() {
  const { store } = useScope();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (args: { reviewId: string; reply: string; confirmPromises?: boolean }) =>
      api.post<{ status: string }>(store.path(consolePaths.reviewDone(args.reviewId)), { reply: args.reply, ...(args.confirmPromises ? { confirmPromises: true } : {}) }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["commerce-reputation-summary"] });
      void qc.invalidateQueries({ queryKey: ["commerce-reputation-list"] });
      void qc.invalidateQueries({ queryKey: [CONSOLE_KEY, "reviews"] });
    },
  });
}

// -- Promo messages -------------------------------------------------------------------------------------------------

export function usePromoDrafts() {
  const { store, enabled, key } = useScope();
  return useQuery<PromoDraft[]>({
    queryKey: [CONSOLE_KEY, "drafts", ...key],
    queryFn: async () => (await api.get<{ drafts: PromoDraft[] }>(store.path(consolePaths.drafts))).drafts,
    enabled,
    retry: false,
  });
}

export type PromoDraftInput = Omit<PromoDraft, "createdAt" | "updatedAt" | "id" | "scheduledFor" | "promo" | "offerCampaignId"> & { id?: string; scheduledFor?: string | null; promo?: { suggestionId?: string; kind: string; angle: string }; offerCampaignId?: string };

export function useSavePromoDraft() {
  const { store } = useScope();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (draft: PromoDraftInput) => {
      const { scheduledFor, ...rest } = draft;
      return (await api.post<{ draft: PromoDraft }>(store.path(consolePaths.drafts), { ...rest, ...(scheduledFor ? { scheduledFor } : {}) })).draft;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: [CONSOLE_KEY, "drafts"] }),
  });
}

export function useDeletePromoDraft() {
  const { store } = useScope();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<{ deleted: boolean }>(store.path(consolePaths.draft(id))),
    onSuccess: () => void qc.invalidateQueries({ queryKey: [CONSOLE_KEY, "drafts"] }),
  });
}

export function useSendPromoTest() {
  const { store } = useScope();
  return useMutation({
    mutationFn: (args: { templateName: string; language: string; bodyParams: string[] }) => api.post<{ sent: boolean; to: string }>(store.path(consolePaths.promoTest), args),
  });
}

export function useRewritePromo() {
  const { store } = useScope();
  return useMutation({
    mutationFn: async (args: { templateBody: string; bodyParams: string[]; hint?: string }) => (await api.post<{ bodyParams: string[] }>(store.path(consolePaths.promoRewrite), args, newActionKey())).bodyParams,
  });
}
