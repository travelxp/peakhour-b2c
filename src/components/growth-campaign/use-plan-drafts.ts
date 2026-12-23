"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { planApi, type CampaignPlan, type PlanDraftAnswer, type PlanDraftRequest, type PlanWordsAnswer, type PlanWordsFields } from "@/lib/api/campaign-plan";
import type { SettingsChannelKey } from "@/lib/channel-settings-spec";
import { CREDITS_KEY } from "@/hooks/use-credits";
import { useAuth } from "@/providers/auth-provider";
import { serverTime, startRunning, startStalled } from "@/lib/plan-started";
import { useServerClock } from "./use-start-clock";

/**
 * The plans saved on the server for the signed-in business (CA-1). The key carries the business, so switching business never shows another's plans.
 * Every hook here is a thin wrapper over `planApi`; the plan's own rules live in the api.
 */
export const PLANS_KEY = "growth-plans";

function useBusinessKey(): string | undefined {
  const { business } = useAuth();
  return business?._id;
}

/** Drafts and saved-paused plans first as the api returns them (newest change first). `ready` is false until the first read has answered. */
export function usePlanDrafts(): { drafts: CampaignPlan[]; ready: boolean; isError: boolean; refetch: () => void } {
  const businessId = useBusinessKey();
  const q = useQuery({ queryKey: [PLANS_KEY, businessId, "list"], queryFn: () => planApi.list(), enabled: !!businessId, staleTime: 15_000 });
  // ★a plan whose Start is running has status `starting`, so it is never a draft here: it is listed with the started plans, as Starting (round 11: the status and the in_progress record are written in one claim, so a draft never reads in_progress)
  const drafts = (q.data?.plans ?? []).filter((p) => p.status === "draft" || p.status === "saved_paused");
  return { drafts, ready: !!businessId && !q.isPending, isError: q.isError, refetch: () => void q.refetch() };
}

/** Plans that were started (or tried): the Campaigns list groups their campaigns, and a campaign page says which plan it came from. Same read as the drafts, so it costs no second request. */
export function useStartedPlans(): { plans: CampaignPlan[]; ready: boolean; clock: number } {
  const businessId = useBusinessKey();
  const q = useQuery({ queryKey: [PLANS_KEY, businessId, "list"], queryFn: () => planApi.list(), enabled: !!businessId, staleTime: 15_000 });
  // ★A START THAT IS TAKING LONGER IS LISTED WITH THE STARTED PLANS (round 9), with a "Taking longer" pill from the same server clock
  const plans = (q.data?.plans ?? []).filter((p) => p.status === "started" || p.status === "start_failed" || startRunning(p));
  const clock = useServerClock(plans, q.dataUpdatedAt);
  return { plans, ready: !!businessId && !q.isPending, clock };
}

/** How often a plan that is still starting is read again. */
export const PLAN_POLL_MS = 3000;
/** How often once the server's cutoff has passed and the api has not finalised it: slowly, and never stopping until a final status. */
export const SLOW_POLL_MS = 30_000;

/**
 * How long until a plan is read again. ★ONE RULE WITH `startRunning`: while the status is `starting` it asks every few seconds, and past the server's cutoff every 30 seconds; it NEVER stops on a
 * non-final status. A final status (or no plan) ends it.
 */
export function planRefetchMs(plan: Pick<CampaignPlan, "status" | "start" | "serverNow"> | undefined, receivedAt: number, localNow: number = Date.now()): number | false {
  if (!plan || !startRunning(plan)) return false;
  return startStalled(plan, serverTime(plan, receivedAt, localNow)) ? SLOW_POLL_MS : PLAN_POLL_MS;
}

/** One plan by id; `error` is set for a plan that is not this business's (404) and for any failed read. */
export function usePlan(id: string) {
  const businessId = useBusinessKey();
  // ★While Start is running ("starting") the page asks again every few seconds, so each channel's answer appears without a reload.
  return useQuery({
    queryKey: [PLANS_KEY, businessId, "one", id],
    queryFn: async () => (await planApi.get(id)).plan,
    enabled: !!businessId && !!id,
    staleTime: 0,
    retry: false,
    refetchInterval: (q) => planRefetchMs(q.state.data, q.state.dataUpdatedAt),
  });
}

/** Save a new plan; the list is read again. */
export function useCreatePlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (plan: CampaignPlan) => (await planApi.create(plan)).plan,
    onSuccess: () => void qc.invalidateQueries({ queryKey: [PLANS_KEY] }),
  });
}

/** Save the changes to a plan. The answer is the server's copy; the list is read again. */
export function useSavePlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (plan: CampaignPlan) => (await planApi.update(plan)).plan,
    onSuccess: (saved) => {
      void qc.invalidateQueries({ queryKey: [PLANS_KEY], predicate: (q) => q.queryKey[2] === "list" });
      qc.setQueriesData({ queryKey: [PLANS_KEY], predicate: (q) => q.queryKey[2] === "one" && q.queryKey[3] === saved.id }, saved);
    },
  });
}

/** Start a plan: it creates on every chosen channel, or on none. The plan and the list are read again, and so are the campaigns and the Peaks balance is untouched (start is not a priced task). */
export function useStartPlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => planApi.start(id),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: [PLANS_KEY] });
      void qc.invalidateQueries({ queryKey: ["growth-v2"] });
    },
  });
}

/** Retry ONE channel of a start that did not finish (same route and role gate as Start). The plan, the list and the campaigns are read again. */
export function useRetryChannel(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (channel: SettingsChannelKey) => planApi.retryChannel(id, channel),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: [PLANS_KEY] });
      void qc.invalidateQueries({ queryKey: ["growth-v2"] });
    },
  });
}

/** The most to pay for one order, from the store's own margin (CA-4). Never a guess: null with a reason. */
export function useProfitGuard(currency: string | undefined) {
  const businessId = useBusinessKey();
  return useQuery({ queryKey: [PLANS_KEY, businessId, "profit-guard", currency], queryFn: () => planApi.profitGuard(currency!), enabled: !!businessId && !!currency, staleTime: 5 * 60_000, retry: false });
}

/**
 * What to expect from the SAVED plan (CA-6). It is read for the saved copy, so `fingerprint` (what the estimate depends on: budget, apps, currency) is part of the
 * key and the page asks again after the save lands.
 */
export function usePlanForecast(id: string | undefined, fingerprint: string, enabled: boolean) {
  const businessId = useBusinessKey();
  return useQuery({ queryKey: [PLANS_KEY, businessId, "forecast", id, fingerprint], queryFn: () => planApi.forecast(id!), enabled: enabled && !!businessId && !!id, staleTime: 60_000, retry: false });
}

/**
 * The plan's products by name with days of stock left (free, reads only). The key carries the product list, so picking another product asks again; a failed read is `isError`,
 * and the page then says so instead of showing no stock line as if the stock were fine.
 */
export function usePlanCover(id: string | undefined, productIds: readonly string[], enabled = true, savedStamp = 0) {
  const businessId = useBusinessKey();
  // the api reads the SAVED plan's products, so a save (`savedStamp`) is part of the key: after a save the stock is asked again, never read from before it
  return useQuery({ queryKey: [PLANS_KEY, businessId, "cover", id, [...productIds].sort().join(","), savedStamp], queryFn: () => planApi.cover(id!), placeholderData: keepPreviousData, enabled: enabled && !!businessId && !!id && productIds.length > 0, staleTime: 60_000, retry: false });
}

/** The occasion's ship-by day and each chosen audience's size, from the api (two reads that fail on their own: the answer says which). */
export function usePlanFacts(id: string | undefined, savedStamp: number, enabled = true) {
  const businessId = useBusinessKey();
  return useQuery({ queryKey: [PLANS_KEY, businessId, "facts", id, savedStamp], queryFn: () => planApi.facts(id!), placeholderData: keepPreviousData, enabled: enabled && !!businessId && !!id, staleTime: 60_000, retry: false });
}

/** What Start would find, from the api. It reads the SAVED plan, so `savedStamp` (a count that moves with every save) is part of the key: a save asks again. */
export function usePlanPreflight(id: string | undefined, savedStamp: number, enabled: boolean) {
  const businessId = useBusinessKey();
  return useQuery({ queryKey: [PLANS_KEY, businessId, "preflight", id, savedStamp], queryFn: () => planApi.preflight(id!), enabled: enabled && !!businessId && !!id, staleTime: 0, retry: false, placeholderData: keepPreviousData });
}

/** The person's own calendar day, `YYYY-MM-DD`. The api uses it only when the business has no time zone of its own. */
export function localDay(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * The four suggestions on New campaign, each with its one fact from the store's own data (`GET /v1/growth/plans/suggestions`). Free. The key carries the business, so switching business never shows another's.
 * Never an error wall: a failed read is `isError`, and the page then shows the fixed phrasings (labelled as phrasings, not facts).
 */
export function usePlanSuggestions(currency: string | undefined) {
  const businessId = useBusinessKey();
  return useQuery({ queryKey: [PLANS_KEY, businessId, "suggestions", currency], queryFn: () => planApi.suggestions(currency!, localDay(new Date())), enabled: !!businessId && !!currency, staleTime: 5 * 60_000, retry: false });
}

/** A free draft from the store's own data. Nothing is saved or charged; the caller shows the plan, applies the person's choices, then saves it. */
export function usePlanDraftFromData() {
  return useMutation({ mutationFn: (body: PlanDraftRequest): Promise<PlanDraftAnswer> => planApi.draft(body) });
}

/** A sentence into plan fields: a priced task (`growth.plan_in_words`). The caller shows the fields and decides; nothing is saved here. */
export function usePlanWords() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { text: string; currency: string; planId?: string; connectedChannels?: SettingsChannelKey[]; quoteToken?: string }): Promise<PlanWordsAnswer> => {
      const { quoteToken, ...body } = v;
      return planApi.words(body, quoteToken);
    },
    // The receipt that was shown has been used, and the balance moved.
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ["peaks-quote"] });
      void qc.invalidateQueries({ queryKey: [CREDITS_KEY] });
    },
  });
}

export type { PlanWordsFields };


/** The plan's story: what its switches did (stock pauses, weekly moves, older campaigns paused at Start). */
export function usePlanEvents(id: string, enabled = true) {
  const businessId = useBusinessKey();
  return useQuery({ queryKey: [PLANS_KEY, businessId, "events", id], queryFn: async () => (await planApi.events(id)).events, enabled: enabled && !!businessId && !!id, staleTime: 15_000, retry: false });
}

/** Undo one event's change (owner or admin; the api decides too). The story, the plan and the campaigns are read again. */
export function useUndoPlanEvent(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (eventId: string) => planApi.undoEvent(id, eventId),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: [PLANS_KEY] });
      void qc.invalidateQueries({ queryKey: ["growth-v2"] });
    },
  });
}
