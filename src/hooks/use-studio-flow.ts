"use client";

import { useRef, useCallback } from "react";
import { keepPreviousData, onlineManager, useInfiniteQuery, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";
import type { MetaLoginInfo } from "@/lib/integrations-meta";
import { getBrandKit, BRAND_KIT_QUERY_KEY } from "@/lib/api/brand-kit";
import {
  studioApi,
  type BriefBody,
  type BriefPatch,
  type CreativeView,
  type PressKind,
  type PressQuote,
  type PressReceipts,
  type QuoteKind,
  type SettingsPatch,
  type ShortlistResponse,
  type TweakOp,
  type TweakResult,
} from "@/lib/api/creative-studio";
import { creativeApi, mergeSettings, type PostFormat, type StudioAvailability } from "@/lib/api/creative";
import { STUDIO_KEYS } from "@/hooks/use-studio";
import { jobsKeys } from "@/hooks/use-jobs";
import { CREDITS_KEY } from "@/hooks/use-credits";
import { usePeaksQuote } from "@/hooks/use-peaks-quote";
import { STUDIO_ACTIONS } from "@/lib/api/peaks";
import { driveAbilities } from "@/lib/drive/files-state";
import { assertOnline, derivePressQuote, gotNoAnswer, groupProducts, isWorking, paletteFromKit, pollInterval, runningIn, type PressQuoteState } from "@/lib/studio-flow";
import { holdOnItsWay, withTimeLimit } from "@/lib/studio-on-the-way";
import { studioConnectedChannels } from "@/lib/studio-publish";
import type { MetaPublishAnswer } from "@/lib/channel-connection";
import { useAuth } from "@/providers/auth-provider";

/** Query keys for the creative flow, in one place so a mutation can name the ones it changes. */
export const FLOW_KEYS = {
  creative: "studio-creative",
  pressQuote: "studio-press-quote",
  shortlist: "studio-shortlist",
  productImages: "studio-product-images",
  storeProducts: "studio-store-products",
  placements: "studio-placements",
  /** The batch grid's read (S16): a heart, a skip or a final anywhere changes what it shows. */
  batch: "studio-batch",
} as const;

/** What the signed-in person may do in Studio: an editor and above spend Peaks and change things; a viewer reads (spec 3). */
export function useStudioAbilities(): { canMake: boolean } {
  const { org, orgs } = useAuth();
  const role = orgs?.find((o) => o._id === org?._id)?.role;
  return { canMake: driveAbilities(role).canEdit };
}

/** How many products the store has, for "142 in your store" on Make. A failed read says nothing (the card keeps its plain line), never "0". */
export function useStoreProductCount() {
  const s = useScope();
  return useQuery({
    queryKey: [FLOW_KEYS.storeProducts, s.org, s.business],
    queryFn: () => studioApi.storeProducts(),
    enabled: s.ready,
    staleTime: 60_000,
    retry: false,
  });
}

function useScope() {
  const { isAuthenticated, org, business } = useAuth();
  return { ready: isAuthenticated && !!org?._id && !!business?._id, org: org?._id ?? null, business: business?._id ?? null };
}

/**
 * The creative page's one read, polled while anything is being made: every 1.5 s for the first 30 s, then every 4 s, and not at all when
 * nothing is in flight. A refetch on window focus catches up a tab that was in the background. A poll that fails keeps the page as it was.
 */
export function useCreative(id: string | undefined) {
  const s = useScope();
  // When the current spell of work began: the 1.5 s pace is for the first 30 s of each press, not of the page's life.
  const workSince = useRef<number | null>(null);
  return useQuery<CreativeView>({
    queryKey: [FLOW_KEYS.creative, s.org, s.business, id ?? null],
    queryFn: () => studioApi.creative(id!),
    enabled: s.ready && !!id,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchInterval: (q) => {
      if (!isWorking(q.state.data)) {
        workSince.current = null;
        return false;
      }
      workSince.current ??= Date.now();
      return pollInterval(q.state.data, Date.now() - workSince.current);
    },
  });
}

/**
 * The price of a press, fetched when the surface opens (`enabled`) and kept fresh every five minutes while open: ONE total to show and the
 * receipts to send back. A switched-off use case is `notReleased`, never an error and never a price.
 */
export function usePressQuote(id: string | undefined, kind: QuoteKind, count: number | undefined, enabled: boolean, version?: string, previewId?: string): PressQuoteState & { refetch: () => Promise<unknown> } {
  const s = useScope();
  const on = enabled && s.ready && !!id;
  const q = useQuery<PressQuote>({
    queryKey: [FLOW_KEYS.pressQuote, s.org, s.business, id ?? null, kind, count ?? null, version ?? null, previewId ?? null],
    queryFn: () => studioApi.pressQuote(id!, kind, count, previewId),
    enabled: on,
    retry: false,
    staleTime: 5 * 60 * 1000,
    refetchInterval: on ? 5 * 60 * 1000 : false,
  });
  const state = derivePressQuote({
    enabled: on,
    // eslint-disable-next-line react-hooks/purity -- reading the clock during render is how a lapsed receipt is withheld; the refetch above closes the window
    now: Date.now(),
    isFetching: q.isFetching,
    data: q.data,
    error: q.error,
  });
  return { ...state, refetch: q.refetch };
}

/**
 * The price of a first press for a plan that is NOT saved yet and has no product (so no cut-out): the api prices that press as `creative.make_previews` × `count`, so this
 * receipt is good for it. It lets a plan idea the merchant is only looking at show its price without a plan being saved for it.
 */
export function useUnsavedPreviewsQuote(count: number, enabled: boolean): PressQuoteState & { refetch: () => Promise<unknown> } {
  const qc = useQueryClient();
  const q = usePeaksQuote(STUDIO_ACTIONS.makePreviews, enabled, { units: count });
  return {
    quote: q.quote ? { main: q.quote, cutout: null, totalPeaks: q.quote.peaks } : undefined,
    loading: q.loading,
    unavailable: q.unavailable,
    notReleased: false,
    refetch: () => qc.invalidateQueries({ queryKey: ["peaks-quote", STUDIO_ACTIONS.makePreviews] }),
  };
}

/** The price of Make final for `units` previews (the Peaks quote of `creative.make_final`). */
export function useFinalQuote(units: number, enabled: boolean) {
  return usePeaksQuote(STUDIO_ACTIONS.makeFinal, enabled && units >= 1, { units });
}

/** Everything waiting: hearted previews, and previews whose heart a change lapsed. Polled while a final is on its way. */
export function useShortlist(enabled = true) {
  const s = useScope();
  return useQuery<ShortlistResponse>({
    queryKey: [FLOW_KEYS.shortlist, s.org, s.business],
    queryFn: () => studioApi.shortlist(),
    enabled: enabled && s.ready,
    retry: false,
    staleTime: 15_000,
    refetchOnWindowFocus: true,
    refetchInterval: (q) => (q.state.data?.items.some((i) => i.state === "finalizing") ? 4000 : false),
  });
}

/** The brand kit's colours as the picks of the colour control, with the keys the api answers to. */
export function useStudioPalette(enabled = true) {
  const s = useScope();
  return useQuery({
    queryKey: BRAND_KIT_QUERY_KEY,
    queryFn: getBrandKit,
    select: (kit) => paletteFromKit(kit.effective.colors),
    enabled: enabled && s.ready,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
}

/** The Library's product photos, paged; the picker groups them into products. */
export function useProductImages(enabled = true, search = "") {
  const s = useScope();
  const q = useInfiniteQuery({
    queryKey: [FLOW_KEYS.productImages, s.org, s.business, search],
    queryFn: ({ pageParam }) => studioApi.productImages({ ...(pageParam ? { after: pageParam } : {}), ...(search ? { search } : {}), limit: 100 }),
    initialPageParam: "" as string,
    getNextPageParam: (last) => last.next ?? undefined,
    enabled: enabled && s.ready,
    retry: false,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
    // Photos arrive while a store import runs: look again until it is done.
    // Only a single page is cheap to look at again: with more pages loaded the merchant is browsing, and an import's progress can wait.
    refetchInterval: (query) =>
      query.state.data?.pages.length === 1 && query.state.data.pages[0]!.imports.some((i) => i.status === "running") ? 5000 : false,
  });
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  return { ...q, products: groupProducts(items), imports: q.data?.pages[0]?.imports ?? [] };
}

// ── Mutations ─────────────────────────────────────────────────────────────────────────────────────────────

export function useCreateBrief() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: BriefBody) => studioApi.createBrief(body),
    // a brief made for a plan changes that plan's "Made in Studio" list: it is read again, so the way back shows it
    onSuccess: (_data, body) => {
      if (body.planId) void qc.invalidateQueries({ queryKey: ["plan-creatives"] });
    },
  });
}

/** Puts away a plan screen's brief that nothing was made from (the merchant switched picture and words): deleted through Studio's own delete, then the plan's list is read again. */
export function useDiscardBrief() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => creativeApi.deleteCreative(id),
    onSettled: () => void qc.invalidateQueries({ queryKey: ["plan-creatives"] }),
  });
}

/**
 * Puts away a plan that was saved only for a press the api then refused. ★The api moves a plan out of `brief` the moment a press starts, so the status is read first: a plan
 * that is anything else has started (a lost answer, for example) and is kept. Answers whether it was put away.
 */
export function useDiscardUnstarted() {
  return useMutation({
    mutationFn: async (id: string): Promise<boolean> => {
      try {
        if ((await studioApi.creative(id)).status !== "brief") return false;
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) return true; // put away already (the answer to the delete was lost)
        throw e;
      }
      await creativeApi.deleteCreative(id);
      return true;
    },
  });
}

export function usePatchBrief(id: string | undefined) {
  return useMutation({ mutationFn: (patch: BriefPatch) => studioApi.patchBrief(id!, patch) });
}

export interface PressVars {
  id: string;
  kind: PressKind;
  count?: number;
  previewId?: string;
  /** For new_background: the place the merchant asked for, in their words. */
  scene?: string;
  receipts: PressReceipts;
}

/**
 * One charged press (previews, one more, another background, new wording). One call of `mutate` is one click, so it carries one
 * Idempotency-Key. On success the page's read and the balance refresh and the price that was used is thrown away (the next press asks again).
 */
export function usePress() {
  const qc = useQueryClient();
  return useMutation({
    networkMode: "always",
    mutationFn: (v: PressVars) => {
      assertOnline();
      if (v.kind === "new_background") return studioApi.newBackground(v.id, v.previewId!, v.receipts, v.scene);
      if (v.kind === "wording") return studioApi.newWording(v.id, v.receipts);
      // "One more" (kind "more") sends no count (the api makes one); "2 more like this" sends 2, the same count the quote was asked for (a words press sends none).
      return studioApi.makePreviews(v.id, v.kind === "more" ? v.count : (v.count ?? 4), v.receipts);
    },
    onSettled: (_data, error, v) => {
      void qc.invalidateQueries({ queryKey: [FLOW_KEYS.creative] });
      void qc.invalidateQueries({ queryKey: [CREDITS_KEY] });
      if (!error) {
        // The running-jobs strip should show this press at once.
        void qc.invalidateQueries({ queryKey: jobsKeys.all });
      }
      // A receipt that was used is spent, and one the api refused is never re-sent: the next press must carry a fresh one. After any other
      // failure (a lost connection, a refusal for want of Peaks) the price the merchant saw is still the price, and Try again sends it.
      if (!error || (error instanceof ApiError && error.code === "QUOTE_NOT_HONOURED")) {
        void qc.resetQueries({ predicate: (q) => q.queryKey[0] === FLOW_KEYS.pressQuote && q.queryKey[3] === v.id });
        // The receipt may have been the one shown before the plan was saved (`useUnsavedPreviewsQuote`): it is spent too.
        if (v.kind === "previews") void qc.resetQueries({ queryKey: ["peaks-quote", STUDIO_ACTIONS.makePreviews] });
      }
    },
  });
}

/** Put a changed look in place of the old one everywhere it is shown. */
export function showLook(qc: QueryClient, creativeId: string, previewId: string, r: TweakResult) {
  qc.setQueriesData<CreativeView>({ queryKey: [FLOW_KEYS.creative] }, (old) =>
    old && old.id === creativeId
      ? {
          ...old,
          approval: r.approval,
          // The answer has no product names (the api builds it without them): keep the one the page already holds.
          previews: old.previews.map((p) => (p.id === previewId ? { ...r.preview, productTitle: r.preview.productTitle ?? p.productTitle } : p)),
        }
      : old,
  );
  void qc.invalidateQueries({ queryKey: [FLOW_KEYS.shortlist] });
  void qc.invalidateQueries({ queryKey: [FLOW_KEYS.batch] });
}

/** When to look again after a typed request got no answer. The api gives a reading 60 seconds, then draws. */
export const TYPED_LATE_READS_MS = [5_000, 15_000, 30_000, 60_000, 75_000];

/** "Say what to change": one typed request, charged for being read. The receipt is spent by an answer, so the next request asks its price again. */
export function useTypedChange(creativeId: string) {
  const qc = useQueryClient();
  return useMutation({
    networkMode: "always",
    mutationFn: async (v: { previewId: string; baseVersion: number; text: string; receipts: PressReceipts }) => {
      assertOnline();
      return studioApi.typedChange(creativeId, v.previewId, v.baseVersion, v.text, v.receipts);
    },
    onMutate: async () => {
      await qc.cancelQueries({ queryKey: [FLOW_KEYS.creative] });
    },
    onSuccess: async (r, v) => {
      // The reading takes seconds: a read that began meanwhile may hold the old look, and must not land on top of the new one.
      await qc.cancelQueries({ queryKey: [FLOW_KEYS.creative] });
      if (r.look) showLook(qc, creativeId, v.previewId, r.look);
      // The read cancelled above may have been the one another press was waiting for (a new job, a look the api could not read back): always ask again.
      void qc.invalidateQueries({ queryKey: [FLOW_KEYS.creative] });
    },
    onError: (error) => {
      void qc.invalidateQueries({ queryKey: [FLOW_KEYS.creative] });
      // The connection went, but the api may still be reading the request: keep looking until its limit, so "Check the picture" is about the picture as it really is.
      if (gotNoAnswer(error)) for (const ms of TYPED_LATE_READS_MS) setTimeout(() => void qc.invalidateQueries({ queryKey: [FLOW_KEYS.creative] }), ms);
    },
    onSettled: (_data, error) => {
      void qc.invalidateQueries({ queryKey: [CREDITS_KEY] });
      if (!error || (error instanceof ApiError && error.code === "QUOTE_NOT_HONOURED")) {
        void qc.resetQueries({ predicate: (q) => q.queryKey[0] === FLOW_KEYS.pressQuote && q.queryKey[3] === creativeId && q.queryKey[4] === "typed_change" });
      }
    },
  });
}

/** A free tweak. The answer carries the re-rendered preview, which replaces the old one in the cache at once. */
export function useTweak(creativeId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { previewId: string; baseVersion: number; op: TweakOp }) => studioApi.tweak(creativeId, v.previewId, v.baseVersion, v.op),
    // A poll still on its way must not land after the change and put the old version back.
    onMutate: async () => {
      await qc.cancelQueries({ queryKey: [FLOW_KEYS.creative] });
    },
    onSuccess: (r, v) => showLook(qc, creativeId, v.previewId, r),
    onError: () => {
      // A conflict or a refusal: show whatever is really there now.
      void qc.invalidateQueries({ queryKey: [FLOW_KEYS.creative] });
    },
  });
}

/** The heart. Optimistic: the card changes at once and goes back if the api says no. */
export function useHeart(creativeId: string) {
  const qc = useQueryClient();
  return useMutation({
    // ★A heart is part of a paid press: parked for later, the press would go on and buy when the line came back.
    networkMode: "always",
    mutationFn: (v: { previewId: string; on: boolean }) => studioApi.heart(creativeId, v.previewId, v.on),
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: [FLOW_KEYS.creative] });
      const before = qc.getQueriesData<CreativeView>({ queryKey: [FLOW_KEYS.creative] });
      qc.setQueriesData<CreativeView>({ queryKey: [FLOW_KEYS.creative] }, (old) =>
        old && old.id === creativeId
          ? {
              ...old,
              previews: old.previews.map((p) =>
                p.id === v.previewId ? { ...p, liked: v.on, state: v.on ? "shortlisted" : "ready", lapsedBecause: null } : p,
              ),
            }
          : old,
      );
      return { before };
    },
    onError: (_e, _v, ctx) => {
      for (const [key, data] of ctx?.before ?? []) qc.setQueryData(key, data);
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: [FLOW_KEYS.creative] });
      void qc.invalidateQueries({ queryKey: [FLOW_KEYS.shortlist] });
      void qc.invalidateQueries({ queryKey: [FLOW_KEYS.batch] });
    },
  });
}

/** Take a preview off the shortlist from the Shortlist page (any creative). */
export function useRemoveFromShortlist() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { creativeId: string; previewId: string }) => studioApi.heart(v.creativeId, v.previewId, false),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: [FLOW_KEYS.shortlist] });
      void qc.invalidateQueries({ queryKey: [FLOW_KEYS.creative] });
    },
  });
}

export function useSkip(creativeId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { previewId: string; reasons: string[] }) => studioApi.skip(creativeId, v.previewId, v.reasons),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: [FLOW_KEYS.creative] });
      void qc.invalidateQueries({ queryKey: [FLOW_KEYS.shortlist] });
      void qc.invalidateQueries({ queryKey: [FLOW_KEYS.batch] });
    },
  });
}

/** Make final for the chosen previews: one press, finals made one after another. */
export function useMakeFinals() {
  const qc = useQueryClient();
  const businessId = useAuth().business?._id ?? "";
  /** What a press for finals can change, read again. Settles with the lists. */
  const reread = () => {
    void qc.invalidateQueries({ queryKey: jobsKeys.all });
    void qc.invalidateQueries({ queryKey: ["peaks-quote"] });
    void qc.invalidateQueries({ queryKey: [CREDITS_KEY] });
    return Promise.all([FLOW_KEYS.creative, FLOW_KEYS.shortlist, FLOW_KEYS.batch].map((key) => qc.invalidateQueries({ queryKey: [key] })));
  };
  return useMutation({
    // ★NEVER PARKED FOR LATER: offline a press fails at once. Queued, it would buy by itself when the line came back.
    networkMode: "always",
    mutationFn: async (v: { items: Array<{ creativeId: string; previewId: string }>; quoteToken: string | undefined; wordsToken?: string }) => {
      assertOnline();
      const sent = studioApi.makeFinals(v.items, v.quoteToken, v.wordsToken);
      let answered = false;
      const done = () => void (answered = true);
      void sent.then(done, done);
      try {
        return await withTimeLimit(sent);
      } catch (e) {
        // Given up on, not cancelled: what it did is read when its answer does come.
        if (!answered) void sent.then(reread, reread);
        throw e;
      }
    },
    // Held from the press until it is known what it did.
    onMutate: (v) => {
      const ids = v.items.map((i) => i.previewId);
      holdOnItsWay(qc, businessId, ids, true);
      return { businessId, ids };
    },
    onSettled: (data, error, v, held) => {
      // The receipt for setting words again is spent with the press (or refused): the next press asks again.
      if (v.wordsToken) void qc.resetQueries({ predicate: (q) => q.queryKey[0] === FLOW_KEYS.pressQuote && q.queryKey[4] === "open_words" });
      const lists = reread();
      if (!held) return;
      // ★What the api is known not to have taken is let go at once, so the next press is never told it is being made. After no answer, all may have been
      // (not offline: nothing can be read then).
      const running = runningIn(error, held.ids);
      const taken = data ? [...data.finals, ...(data.opening ?? [])].map((x) => x.previewId) : running ? [running] : gotNoAnswer(error) && onlineManager.isOnline() ? held.ids : [];
      holdOnItsWay(qc, held.businessId, held.ids.filter((id) => !taken.includes(id)), false);
      // ★Never held for ever: a read that does not come back lets go at the same limit.
      void withTimeLimit(lists)
        .catch(() => undefined)
        .finally(() => holdOnItsWay(qc, held.businessId, taken, false));
    },
  });
}

/** Opening the words or the product of one designed ad: one click, one Idempotency-Key, the receipt that was shown. */
export function useOpenPart(creativeId: string) {
  const qc = useQueryClient();
  return useMutation({
    networkMode: "always",
    mutationFn: async (v: { previewId: string; part: "words" | "product"; receipts: PressReceipts }) => {
      assertOnline();
      return studioApi.openPart(creativeId, v.previewId, v.part, v.receipts);
    },
    onSettled: (_data, error) => {
      void qc.invalidateQueries({ queryKey: [FLOW_KEYS.creative] });
      void qc.invalidateQueries({ queryKey: [CREDITS_KEY] });
      if (!error) void qc.invalidateQueries({ queryKey: jobsKeys.all });
      if (!error || (error instanceof ApiError && error.code === "QUOTE_NOT_HONOURED")) {
        void qc.resetQueries({ predicate: (q) => q.queryKey[0] === FLOW_KEYS.pressQuote && q.queryKey[3] === creativeId });
      }
    },
  });
}

// ── Platform versions, posting and settings (S12, S13, S19) ─────────────────────────────────────────────────

/** The count on the Shortlist tab: hearts only, one cheap read. The key sits under the shortlist's so every change that refreshes the list refreshes this too. */
export function useShortlistCount(enabled = true) {
  const s = useScope();
  return useQuery({
    queryKey: [FLOW_KEYS.shortlist, "count", s.org, s.business],
    queryFn: () => studioApi.shortlistCount(),
    select: (r) => r.count,
    enabled: enabled && s.ready,
    retry: false,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });
}

type IntegrationsAnswer = {
  integrations: Array<{ provider: string; connected?: boolean; account?: { extra?: Record<string, unknown> } } & MetaLoginInfo>;
  metaPublish?: MetaPublishAnswer;
};

function useIntegrations<T>(select: (r: IntegrationsAnswer) => T, enabled: boolean) {
  const s = useScope();
  return useQuery({
    queryKey: ["content-hub-integrations", s.org, s.business],
    queryFn: () => api.get<IntegrationsAnswer>("/v1/integrations"),
    select,
    enabled: enabled && s.ready,
    retry: false,
    staleTime: 30_000,
  });
}

/** Which Studio channels are connected right now (the integrations list, as every other channel surface reads it). */
export function useConnectedChannels(enabled = true) {
  return useIntegrations((r) => studioConnectedChannels(r.integrations, r.metaPublish), enabled);
}

/** What the `facebook` row says about the Meta logins, for a connect link. */
export function useMetaLogin() {
  return useIntegrations((r): MetaLoginInfo => {
    const row = r.integrations.find((i) => i.provider === "facebook");
    return { metaLogin: row?.metaLogin, metaConnections: row?.metaConnections };
  }, true);
}

/** The sizes the chosen channels offer, for one final. */
export function usePlacements(channels: string[], format: PostFormat, finalId: string, enabled: boolean) {
  const s = useScope();
  const key = [...channels].sort().join(",");
  return useQuery({
    queryKey: [FLOW_KEYS.placements, s.org, s.business, finalId, format, key],
    queryFn: () => studioApi.placements(channels, format, finalId),
    select: (r) => r.placements,
    enabled: enabled && s.ready && channels.length > 0,
    retry: false,
    staleTime: 60_000,
  });
}

/** Free: draw the chosen sizes from the final. */
export function useRenderVersions(creativeId: string, finalId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (placementKeys: string[]) => studioApi.renderVersions(creativeId, finalId, placementKeys),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: [FLOW_KEYS.creative] });
      void qc.invalidateQueries({ queryKey: [FLOW_KEYS.placements] });
    },
  });
}

/** Quoted per size: the sizes that need more background. One click, one Idempotency-Key. */
export function useExtendVersions(creativeId: string, finalId: string) {
  const qc = useQueryClient();
  return useMutation({
    networkMode: "always",
    mutationFn: async (v: { placementKeys: string[]; quoteToken: string | undefined }) =>
      (assertOnline(), true) &&
      studioApi.extendVersions(creativeId, finalId, v.placementKeys, v.quoteToken),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: jobsKeys.all });
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: [FLOW_KEYS.creative] });
      void qc.invalidateQueries({ queryKey: [FLOW_KEYS.placements] });
      void qc.invalidateQueries({ queryKey: ["peaks-quote"] });
      void qc.invalidateQueries({ queryKey: [CREDITS_KEY] });
    },
  });
}

/** "Looks different? Tell us". */
export function useReportMismatch() {
  return useMutation({ mutationFn: (v: { finalId: string; text: string | undefined }) => studioApi.reportMismatch(v.finalId, v.text) });
}

/**
 * Save one change to the Studio settings (or Pro tools) on the spot. The answer is written into the availability read so every screen sees it
 * at once; a refusal puts the page back to what the api holds.
 */
export function useSaveStudioSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: SettingsPatch) => studioApi.saveSettings(patch),
    onSuccess: (r) => {
      qc.setQueriesData<StudioAvailability>({ queryKey: [STUDIO_KEYS.availability] }, (old) =>
        old ? { ...old, proTools: r.proTools === true, settings: mergeSettings(old.settings, r.settings) } : old,
      );
    },
    onError: () => {
      void qc.invalidateQueries({ queryKey: [STUDIO_KEYS.availability] });
    },
  });
}

/**
 * Remember which Make page this person chose (owner approved 2026-12-29). ★The cache is changed at the press, so the page being left never sends them back. A save that
 * fails says nothing: they are already on the page they asked for, and the next visit shows the earlier choice.
 */
export function useRememberMakeView() {
  const qc = useQueryClient();
  const { mutate } = useMutation({ mutationFn: (advancedMake: boolean) => studioApi.saveSettings({ advancedMake }) });
  return useCallback(
    (advancedMake: boolean) => {
      qc.setQueriesData<StudioAvailability>({ queryKey: [STUDIO_KEYS.availability] }, (old) => (old ? { ...old, advancedMake } : old));
      mutate(advancedMake);
    },
    [qc, mutate],
  );
}
