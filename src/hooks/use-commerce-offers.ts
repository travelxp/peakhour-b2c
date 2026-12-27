"use client";

import { useCallback, useEffect, useRef } from "react";
import { toast } from "sonner";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, api, newActionKey } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { useActiveStore } from "@/providers/active-store-provider";
import { ME_KEY } from "@/lib/auth-session";
import { scopeEpoch } from "@/lib/plan-stash";
import { OWN_OFFER_BUDGET_KEY, type OwnOfferBudgetView } from "@/hooks/use-own-offer-budget";
import { ACTIONS_KEY } from "@/hooks/use-commerce-actions";
import { NOT_SET_UP_HEAD, composeFailure, consoleSentence, possiblySaved, savedRow } from "@/lib/api/commerce-offers-compose";
import type { ComposeAnswer, ComposeApproved, ComposeBlockers, ComposeGroup, ComposeRefineInput } from "@/lib/api/commerce-offers-compose";
import { offerResultsPath, type OfferResults } from "@/lib/api/offer-results";
import { offerPaths, type AddCodeInput, type ApproveOfferInput, type CampaignIdeasAnswer, type IdeaCheck, type OfferReach, type OffersData, type WaitingOfferIdea } from "@/lib/api/commerce-offers";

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

/** SO6: the offers list re-read every few seconds while an offer is still being set up in Shopify (the Live rule). Its own cache entry (the offers key plus "setup-watch"), so a failed poll never puts `useOffers` into error. */
export function useOffersWhileSettingUp(enabled: boolean) {
  const store = useActiveStore();
  const { isAuthenticated, org, business } = useAuth();
  const key = [...useOffersKey(), "setup-watch"] as const;
  return useQuery<OffersData>({
    queryKey: key,
    queryFn: () => api.get<OffersData>(store.path(offerPaths.list)),
    enabled: enabled && isAuthenticated && !!org?._id && !!business?._id,
    refetchInterval: enabled ? 4_000 : false,
    retry: false,
  });
}

/**
 * The ONE waiting idea a link names (`?item=`), read by id so an idea outside the newest page still opens, shown marked at the top. Off until `enabled`; a 404 is an answer (not waiting any more, or not
 * this store's), never retried.
 */
export function useWaitingIdea(id: string | null, enabled: boolean) {
  const store = useActiveStore();
  const { isAuthenticated, org, business } = useAuth();
  return useQuery<{ idea: WaitingOfferIdea }>({
    queryKey: [OFFERS_KEY, org?._id ?? null, business?._id ?? null, store.merchantId ?? null, "idea", id],
    queryFn: () => api.get<{ idea: WaitingOfferIdea }>(store.path(offerPaths.idea(id as string))),
    enabled: enabled && !!id && isAuthenticated && !!org?._id && !!business?._id,
    staleTime: 30_000,
    retry: false,
  });
}

/**
 * A waiting idea's check: the money at a depth and the store's other discounts. A read, free; `depth` is the one being tried (undefined: the idea's own). The key names the org, the business and the store, so
 * a switch never shows another business's answer; every write refreshes it (it sits under the offers key).
 */
export function useOfferIdeaCheck(id: string, depth: number | undefined, enabled = true, reach?: OfferReach, codeChannels?: string[]) {
  const store = useActiveStore();
  const { isAuthenticated, org, business } = useAuth();
  return useQuery<IdeaCheck>({
    queryKey: [OFFERS_KEY, org?._id ?? null, business?._id ?? null, store.merchantId ?? null, "idea-check", id, depth ?? null, reach ?? null, reach === "code" ? (codeChannels ?? []).join(",") : null],
    queryFn: () => api.get<IdeaCheck>(store.path(offerPaths.check(id, depth, reach, codeChannels))),
    enabled: enabled && isAuthenticated && !!org?._id && !!business?._id,
    staleTime: 60_000,
    retry: false,
    refetchOnWindowFocus: false,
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
      // an approval, a stop or a new limit moves what the offer budget has given, kept and free
      qc.invalidateQueries({ queryKey: [OWN_OFFER_BUDGET_KEY, orgId] }),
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
    mutationFn: ({ id, reach, codeChannels, editedDiscount }) =>
      api.post(store.path(offerPaths.approve(id)), { reach, ...(reach === "code" ? { codeChannels } : {}), ...(editedDiscount !== undefined ? { editedDiscount } : {}) }),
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

// -- "Describe your own offer" (the composer). Preview and edits are free; only the approval charges, and it is never optimistic. --

/** What stops describing an offer (the Offers Engine off, a switch, a release hold): a read. */
export function useComposeBlockers() {
  const store = useActiveStore();
  const { isAuthenticated, org, business } = useAuth();
  return useQuery<ComposeBlockers>({
    queryKey: [OFFERS_KEY, "compose-blockers", org?._id ?? null, business?._id ?? null, store.merchantId ?? null],
    queryFn: () => api.get<ComposeBlockers>(store.path(offerPaths.composeBlockers)),
    enabled: isAuthenticated && !!org?._id && !!business?._id,
    staleTime: 30_000,
    retry: false,
  });
}

/** E3: the store's product groups for the "or pick it" chips. A free read; an api without E3 answers 404 and the screen shows no chips. */
export function useComposeGroups(enabled: boolean) {
  const store = useActiveStore();
  const { isAuthenticated, org, business } = useAuth();
  return useQuery<{ groups: ComposeGroup[]; maxProducts?: number }>({
    queryKey: [OFFERS_KEY, "compose-groups", org?._id ?? null, business?._id ?? null, store.merchantId ?? null],
    queryFn: () => api.get<{ groups: ComposeGroup[]; maxProducts?: number }>(store.path(offerPaths.composeGroups)),
    enabled: enabled && isAuthenticated && !!org?._id && !!business?._id,
    staleTime: 60_000,
    retry: false,
  });
}

/** One turn: the merchant's sentence, an answer to a question, a pick, or a product group chip with its discount and length. */
export function useComposeTurn() {
  const store = useActiveStore();
  return useMutation<ComposeAnswer, Error, { sessionId?: string; text?: string; pick?: string; group?: string; depthPercent?: number; durationHours?: number }>({
    // ★`marginWarnings: true` GOES ON EVERY compose, refine and requote (the api does not remember it on the session). Without it the api leaves a low-margin product out, or refuses the offer.
    mutationFn: (input) => api.post<ComposeAnswer>(store.path(offerPaths.compose), { ...input, marginWarnings: true }),
  });
}

/** A change to the preview (depth, length, a product out or back): free, every gate again. */
export function useComposeRefine() {
  const store = useActiveStore();
  return useMutation<ComposeAnswer, Error, ComposeRefineInput>({
    mutationFn: (input) => api.post<ComposeAnswer>(store.path(offerPaths.composeRefine), { ...input, marginWarnings: true }),
  });
}

/** The business the page is on right now, read from the auth state (`["me"]`) at the moment it is asked: the card and its hook may be long gone by then. */
export function currentBusinessOf(qc: { getQueryData: (key: readonly unknown[]) => unknown }): string | null {
  const me = qc.getQueryData(ME_KEY) as { business?: { _id?: string } | null } | null | undefined;
  return me?.business?._id ?? null;
}
export function sameBusinessNow(qc: { getQueryData: (key: readonly unknown[]) => unknown }, pressBusiness: string | null): boolean {
  return currentBusinessOf(qc) === pressBusiness;
}
/** A reader for the current business, stable across renders, for cleanups that run after a switch. */
export function useCurrentBusinessId(): () => string | null {
  const qc = useQueryClient();
  return useCallback(() => currentBusinessOf(qc), [qc]);
}

/** The approve answer for a card that is gone: a toast naming the Peaks and the outcome, decided from `start.liveState` first like the card is. */
export function toastApproveAnswer(r: ComposeApproved, quotedPeaks?: number) {
  // worded as the card does: this press charged ("N Peaks used."), or a saved row answered again ("saved earlier; nothing more was charged")
  const figure = typeof r.peaks === "number" ? r.peaks : quotedPeaks;
  const thisPress = r.charged === true && (typeof figure !== "number" || figure > 0);
  const resumed = r.charged !== true && r.alreadySaved === true;
  const paid = thisPress ? (typeof figure === "number" ? `${figure} Peaks used.` : "Peaks were used.") : resumed ? "This offer was saved earlier; nothing more was charged." : "";
  const say = (...parts: Array<string | null | undefined>) => parts.filter(Boolean).join(" ");
  const sentence = consoleSentence(r.start?.message);
  const RUNNING = "Check Offers › Running to see where it stands.";
  const ls = r.start?.liveState;
  if (ls === "completed") return void toast.success(say("This offer has already finished.", paid));
  if (ls === "setting_up") return void toast.success(say("Offer approved.", paid, "Setting up in Shopify…", RUNNING));
  if (ls === "live" || ls === "scheduled") return void toast.success(say("Offer approved.", paid, RUNNING));
  const st = r.start?.status;
  // in the order the card places an answer: approved but not live and not retrying is the failed card, before any status
  if (ls === "not_live" && r.start?.approved === true && r.start?.retrying !== true && st !== "rejected" && st !== "expired") return void toast.warning(say(NOT_SET_UP_HEAD, sentence ?? (r.start.campaignId ? "Check Offers › Ended to see it." : thisPress || resumed ? "" : "Nothing more is charged."), paid));
  if (st === "rejected" || st === "expired") return void toast.warning(say("Not started.", sentence, paid));
  if (st === "approved") return void toast.warning(say("Approved, but not set up.", sentence ?? RUNNING, paid));
  if (ls === "not_live") {
    if (r.start?.retrying === true) return void toast.warning(say("Approved, but not set up.", sentence ?? RUNNING, paid));
    if (r.start?.approved === true) return void toast.warning(say(NOT_SET_UP_HEAD, sentence ?? (r.start.campaignId ? "Check Offers › Ended to see it." : thisPress || resumed ? "" : "Nothing more is charged."), paid));
    return void toast.warning(say(sentence ?? "The offer was saved but not started.", paid, "Open Offers › Ideas waiting to finish it."));
  }
  const started = r.start ? r.start.approved === true : r.approved !== false;
  if (started) toast.success(say("Offer approved.", paid, RUNNING));
  else toast.warning(say(sentence ?? "The offer was saved but not started.", paid, "Open Offers › Ideas waiting to finish it."));
}

/** The card is gone and the answer is in: the toast, and the session is closed when nothing was saved. */
export function goneApproveSuccess(r: ComposeApproved, sessionId: string, abandon: (sessionId: string) => void, sameBusiness = true, quotedPeaks?: number) {
  // nothing was saved: the card's own sentence, then the session is closed
  if (!savedRow(r)) toast.warning(consoleSentence(r.start?.message) ?? "This offer could not be started. Nothing was charged.");
  else toastApproveAnswer(r, quotedPeaks);
  // a business switch leaves the session to the stale sweep: the close would go to the other business
  if (sameBusiness && !savedRow(r)) abandon(sessionId);
}
/** The card is gone and the press failed: the sentence, and the session is closed after a definitive refusal (a lost reply, a press still starting or an approved session may be saved, so those are left alone). */
export function goneApproveError(e: unknown, sessionId: string, abandon: (sessionId: string) => void, sameBusiness = true) {
  if (e instanceof ApiError && e.code === "ALREADY_APPROVED") {
    // it did go through: told as the outcome it has, not as an error
    const d = e.details as { liveState?: NonNullable<ComposeApproved["start"]>["liveState"]; campaignId?: string; recommendationId?: string; charged?: boolean; start?: ComposeApproved["start"] } | undefined;
    // as the card builds it: the details' own `start` first, the top-level fields as the fallback
    const start = { ...(d?.start ?? {}), approved: true, ...(d?.start?.liveState === undefined && d?.liveState ? { liveState: d.liveState } : {}), ...(d?.start?.campaignId === undefined && d?.campaignId ? { campaignId: d.campaignId } : {}), ...(d?.start?.recommendationId === undefined && d?.recommendationId ? { recommendationId: d.recommendationId } : {}), ...(d?.start?.charged === undefined && d?.charged === true ? { charged: true } : {}) };
    const as = (e.details as { approvalStatus?: string } | undefined)?.approvalStatus;
    if (start.liveState) toastApproveAnswer({ approved: true, alreadySaved: true, start } as ComposeApproved);
    // no liveState: read the row's own status as the card does
    else if (as === "rejected") toast.warning("Not started. This offer was turned down. Nothing was started.");
    else if (as === "expired") toast.warning("Not started. This offer ran out of time. Nothing was started.");
    else if (as === "executing" || as === "completed") toast.success("Offer approved. Setting up in Shopify…");
    else if (as === "approved") toast.warning("Approved, but not set up. Check Offers › Running to see where it stands.");
    else toast.info("This offer was already approved. Check Offers › Running to see where it stands.");
    return;
  }
  if (e instanceof ApiError && e.code === "APPROVAL_IN_PROGRESS") {
    toast.info("Still starting from your earlier press. Check Offers › Running in a minute.");
    return;
  }
  toast.error(composeFailure(e));
  // a definitive refusal saved nothing: a lost reply or a server error may hide a saved offer, so those are left alone
  const refused = !possiblySaved(e, true) && e instanceof ApiError && e.status >= 400 && e.status < 500;
  if (sameBusiness && refused) abandon(sessionId);
}

/** Approve: the only charge, under the signed quote the preview carried (`x-peaks-quote`), once per press (`Idempotency-Key`). Refreshes the lists when it has answered. */
type ApproveVars = { sessionId: string; quoteToken: string | null; seenConflictIds: string[]; /** SO6: a retry reuses its own key so the press is one press */ actionKey?: Record<string, string>; /** The Peaks the card showed, for a toast when the answer carries no figure. */ quotedPeaks?: number; /** The tick on a warned preview. */ approveLowMargin?: true; /** A budget raised for this offer (owner or admin); saved only if the offer is written. */ raiseBudgetToMinor?: number; /** Set by the hook itself: this press's own number. */ pressNo?: number };
export function useComposeApprove() {
  const store = useActiveStore();
  const refresh = useRefreshAfterWrite();
  // the card is gone (the store or business was switched mid-press): the answer still reaches the merchant, as a toast naming the Peaks and the outcome
  const { business } = useAuth();
  const pressBusiness = business?._id ?? null;
  const qc = useQueryClient();
  // a business switch moves the cookie before ["me"] refreshes: a scope change that began since this card mounted also forbids the close
  const mountEpoch = useRef(scopeEpoch());
  const sameScope = () => scopeEpoch() === mountEpoch.current && sameBusinessNow(qc, pressBusiness);
  const abandon = (sessionId: string) => void api.post(store.path(offerPaths.composeAbandon), { sessionId }).catch(() => undefined);
  const alive = useRef(true);
  // per press (keyed by its variables object): did the card's own per-call callbacks run, and was the gone case told. react-query's query-core runs the per-call callbacks synchronously in its #dispatch,
  // right after this hook's onSettled resolves; they are dropped only if the card unmounted before that. Each press has its own entry, so a later press never reads an earlier one's flags.
  const pressNo = useRef(0);
  const presses = useRef(new Map<number, { handled: boolean; done: boolean }>());
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const mutation = useMutation<ComposeApproved, Error, ApproveVars>({
    mutationFn: ({ sessionId, quoteToken, seenConflictIds, actionKey, approveLowMargin, raiseBudgetToMinor }) =>
      api.post<ComposeApproved>(store.path(offerPaths.composeApprove), { sessionId, seenConflictIds, ...(approveLowMargin ? { approveLowMargin } : {}), ...(raiseBudgetToMinor !== undefined ? { raiseBudgetToMinor } : {}) }, { ...(actionKey ?? newActionKey()), ...(quoteToken ? { "x-peaks-quote": quoteToken } : {}) }),
    // decided AFTER the lists are refreshed: a card that unmounts during the refresh is gone too
    onSettled: async (r, e, v) => {
      const mine = (v.pressNo !== undefined ? presses.current.get(v.pressNo) : undefined) ?? { handled: false, done: false };
      if (v.pressNo !== undefined) setTimeout(() => presses.current.delete(v.pressNo!), 1000);
      const gone = () => {
        if (mine.done) return;
        mine.done = true;
        if (e) goneApproveError(e, v.sessionId, abandon, sameScope());
        else if (r) goneApproveSuccess(r, v.sessionId, abandon, sameScope(), v.quotedPeaks);
      };
      try {
        await refresh();
      } finally {
        if (!alive.current) gone();
        // the card was here at the check but unmounted before its own callbacks ran: they are dropped, so the answer is told here, once
        else setTimeout(() => { if (!mine.handled) gone(); }, 0);
      }
    },
  });
  const baseMutate = mutation.mutate;
  const baseMutateAsync = mutation.mutateAsync;
  const mutate = useCallback<typeof baseMutate>((vars, opts) => {
    const mine = { handled: false, done: false };
    const no = ++pressNo.current;
    presses.current.set(no, mine);
    baseMutate({ ...vars, pressNo: no }, {
      ...opts,
      onSuccess: (...a) => {
        mine.handled = true;
        opts?.onSuccess?.(...a);
      },
      onError: (...a) => {
        mine.handled = true;
        opts?.onError?.(...a);
      },
    });
  }, [baseMutate]);
  // mutateAsync has no per-call callbacks: the answer reaches the caller itself, so it is a press that is always handled
  const mutateAsync = useCallback<typeof baseMutateAsync>((vars, opts) => {
    const mine = { handled: true, done: false };
    const no = ++pressNo.current;
    presses.current.set(no, mine);
    return baseMutateAsync({ ...vars, pressNo: no }, opts);
  }, [baseMutateAsync]);
  return { ...mutation, mutate, mutateAsync };
}

/** A fresh preview, and so a fresh signed price, for the open offer. Free, and it uses none of the offer's changes. */
export function useComposeRequote() {
  const store = useActiveStore();
  return useMutation<ComposeAnswer, Error, { sessionId: string; raiseBudgetToMinor?: number }>({
    mutationFn: (input) => api.post<ComposeAnswer>(store.path(offerPaths.composeRequote), { ...input, marginWarnings: true }),
  });
}

/** Change a live offer's total limit (owner or admin). Not optimistic: the figure moves only when the api has saved it. */
export function useChangeOfferLimit() {
  const store = useActiveStore();
  const qc = useQueryClient();
  const refresh = useRefreshAfterWrite();
  return useMutation<{ spendLimitMinor: number; givenMinor: number | null; budgetFreeMinor: number | null }, Error, { campaignId: string; spendLimitMinor: number }>({
    mutationFn: ({ campaignId, spendLimitMinor }) => api.post(store.path(offerPaths.limit(campaignId)), { spendLimitMinor }),
    // ★the api's own answer goes on the card at once: if the re-read then fails, the old limit must not stay on screen
    onSuccess: (r, { campaignId }) => {
      qc.setQueriesData<OwnOfferBudgetView>({ queryKey: [OWN_OFFER_BUDGET_KEY] }, (view) => {
        const card = view?.budget;
        if (!view || !card?.offers.some((o) => o.campaignId === campaignId)) return view;
        return { ...view, budget: { ...card, freeMinor: r.budgetFreeMinor ?? card.freeMinor, offers: card.offers.map((o) => (o.campaignId === campaignId ? { ...o, limitMinor: r.spendLimitMinor, givenMinor: r.givenMinor ?? o.givenMinor } : o)) } };
      });
    },
    onSettled: refresh,
  });
}

export function useComposeAbandon() {
  const store = useActiveStore();
  return useMutation<unknown, Error, { sessionId: string }>({
    mutationFn: (input) => api.post(store.path(offerPaths.composeAbandon), input),
  });
}

/**
 * OF-5: one offer's results (`GET /v1/commerce/offers/:campaignId/results`), free to view. ★THE KEY NAMES THE ORG, THE BUSINESS AND THE STORE. A failed read is an error the screen shows with a retry (never
 * zeros), and is not retried by itself; a 404 (another store's offer, or one that never reached the store) is an answer. Figures change as orders arrive, so a re-visit reads again after a minute.
 */
export function useOfferResults(campaignId: string) {
  const store = useActiveStore();
  const { isAuthenticated, org, business } = useAuth();
  return useQuery<OfferResults>({
    queryKey: [OFFERS_KEY, org?._id ?? null, business?._id ?? null, store.merchantId ?? null, "results", campaignId],
    queryFn: () => api.get<OfferResults>(store.path(offerResultsPath(campaignId))),
    enabled: isAuthenticated && !!org?._id && !!business?._id && !!campaignId,
    staleTime: 60_000,
    retry: false,
  });
}
