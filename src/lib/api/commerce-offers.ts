import { approvalFailure } from "@/lib/commerce-decide";

/**
 * Typed adapter for Commerce > Offers (`/v1/commerce/offers*`, peakhour-api src/v1/routes/commerce/offers.ts). Pure: path builders, the api's response
 * types and the sentences a screen shows for them. The hooks that call them are `@/hooks/use-commerce-offers`.
 *
 * ★A figure the api did not record is `null`. This file never turns that into a number: an unrecorded cost is "not recorded", never free.
 */

const COMMERCE = "/v1/commerce";

export const offerPaths = {
  list: `${COMMERCE}/offers`,
  /** The ONE waiting idea a link names (404 = not waiting, or not this store's). */
  idea: (id: string) => `${COMMERCE}/offers/ideas/${encodeURIComponent(id)}`,
  approve: (id: string) => `${COMMERCE}/offers/${encodeURIComponent(id)}/approve`,
  stop: (actionId: string) => `${COMMERCE}/offers/${encodeURIComponent(actionId)}/stop`,
  addCode: (campaignId: string) => `${COMMERCE}/offers/${encodeURIComponent(campaignId)}/codes`,
  campaignIdeas: `${COMMERCE}/offers/campaign-ideas`,
  composeBlockers: `${COMMERCE}/offers/compose/blockers`,
  composeIdeas: `${COMMERCE}/offers/compose/ideas`,
  compose: `${COMMERCE}/offers/compose`,
  composeGroups: `${COMMERCE}/offers/compose/groups`,
  composeRefine: `${COMMERCE}/offers/compose/refine`,
  composeApprove: `${COMMERCE}/offers/compose/approve`,
  composeRequote: `${COMMERCE}/offers/compose/requote`,
  composeAbandon: `${COMMERCE}/offers/compose/abandon`,
  limit: (campaignId: string) => `${COMMERCE}/offers/${encodeURIComponent(campaignId)}/limit`,
  /** What the money does at a depth, and which store discounts reach the same products. A read; `depth` is the one being tried (absent: the idea's own). */
  check: (id: string, depth?: number, reach?: OfferReach, codeChannels?: string[]) => {
    const q = new URLSearchParams();
    if (depth !== undefined) q.set("depth", String(depth));
    // always said, "automatic" included: the check judges the reach the approve will be asked for
    if (reach !== undefined) q.set("reach", reach);
    if (reach === "code" && codeChannels && codeChannels.length > 0) q.set("codeChannels", codeChannels.join(","));
    const s = q.toString();
    return `${COMMERCE}/offers/${encodeURIComponent(id)}/check${s ? `?${s}` : ""}`;
  },
  reject: (id: string) => `${COMMERCE}/recommendations/${encodeURIComponent(id)}/reject`,
} as const;

// -- types (the api's `ConsoleOffersData`) ------------------------------------------------------

export type OfferState = "pending" | "scheduled" | "live" | "held" | "failed" | "ended" | "stopped";
export type OfferReach = "automatic" | "code";
export type EngineSkipReason = "engine_off" | "peaks_low" | "no_plan" | "unavailable";

export interface WaitingOfferIdea {
  id: string;
  title: string;
  subtitle: string | null;
  archetype: string;
  depthPercent: number | null;
  durationHours: number | null;
  /** The planned start (ISO) when the idea carries one, else null (it starts when approved). */
  startsAt?: string | null;
  reason: string | null;
  criticLine: string | null;
  /** Set when a review withdrew the idea: it cannot be approved. */
  withdrawn: string | null;
  productCount: number;
  /** Why Approve would be refused for a reason the merchant cannot fix by a discount (the idea lapsed, a product is kept out of discounts). Null = nothing. */
  cannotApprove?: string | null;
  /** False when the store's channel cannot make discount codes. */
  canCode: boolean;
  /** The Peaks the model call cost, for the whole set when `peaksUnits` > 1. Null = not recorded. */
  peaksCharged: number | null;
  peaksUnits: number | null;
  createdAt: string | null;
  /** The offer's money as it was proposed. Null for an older idea with no plan. */
  plan: WaitingIdeaPlan | null;
}

export interface WaitingIdeaPlan {
  currency: string | null;
  price: { fullMinor: number; offerMinor: number } | null;
  margin: { leftPct: number; floorPct: number } | null;
  /** The most the offer may give away in all (minor units). Null = not recorded. */
  spendLimitMinor: number | null;
  /** The highest discount the margin and the store's own limit allow, never above 50. Null = the plan records no allowance. */
  maxDepthPercent: number | null;
  /** True when no payment fee was taken out of the margin. */
  beforePaymentFees: boolean;
  /** True when no whole discount from 1 up fits the margin: there is no lower discount to try. */
  noDepthFits?: boolean;
}

/** The api's `/offers/:id/check`: the money at a depth and the store's other discounts. */
export interface IdeaCheck {
  depthPercent: number;
  money: { currency: string; priceMinor: number; offerPriceMinor: number; marginPct: number; floorPct: number; belowFloor: boolean; refusing?: { productId: string; title: string; reason: "below_floor" | "below_cost" } } | null;
  spendLimitMinor: number | null;
  /** Null when the offer could not be set up at this depth (`wouldRefuse` says why): the store was not asked. */
  conflicts: null | { state: "checked"; items: Array<{ title: string; method: "automatic" | "code"; combines: boolean | null }>; more: number } | { state: "not_checked"; reason?: "rate_limited" };
  /** What Approve would answer at this depth (the approval's own re-check, the margin, a lapse, the budget, an overlap). Null = it would go through. */
  wouldRefuse?: string | null;
  /** The combined-margin block's sentence: Approve would be refused until the other discount is stopped. */
  blocked: string | null;
}

export interface OfferCode {
  id: string;
  channel: string;
  code: string;
  state: string;
  usageLimit: number;
  used: number;
  endedReason?: string;
}

export interface OfferCodes {
  reach: OfferReach;
  codes: OfferCode[];
  pool: number | null;
  unallocated: number | null;
  /** "12 orders used WA15": counts only. */
  sentences: string[];
  /** The next code worth adding: the first place with no code, its plain code and the most orders it could take. Null when there is none to offer. */
  suggestion?: { channel: string; code: string; upToOrders: number } | null;
}

/** The api's `OfferCapView`: a cash limit per order and what it leaves of the percentage. Money in minor units of `currency`. */
export interface OfferCap {
  /** The most one order takes off. Always worded "up to": the live limit can only be this or lower. */
  perOrderMinor: number;
  currency: string;
  depthPercent: number;
  /** A buy-one-get-one: the figures are about the gift. */
  gift?: boolean;
  /** The budget left could not be read, so the percentage is "at most". */
  mayBeLower?: boolean;
  /** Absent: no price was readable, or no price reaches the limit. Then no percentage is claimed. */
  real?: { percentLow: number; percentHigh: number; orderLowMinor: number; orderHighMinor: number };
}

/** "5% off, up to £453.92 an order (about 2.5% on an order of £18,099.00)"; the plain "5% off" with no limit. The figures are the api's: nothing is worked out here. */
export function discountWords(o: { depthPercent: number | null; cap?: OfferCap }, money: (minor: number, currency: string) => string): string | null {
  const depth = o.depthPercent ?? o.cap?.depthPercent ?? null;
  if (depth === null) return null;
  const cap = o.cap;
  if (!cap) return `${depth}% off`;
  const head = `${depth}% off, up to ${money(cap.perOrderMinor, cap.currency)} an order`;
  const r = cap.real;
  if (!r) return head;
  const about = cap.mayBeLower ? "at most about" : "about";
  const percent = r.percentLow === r.percentHigh ? `${r.percentLow}%` : `${r.percentLow}% to ${r.percentHigh}%`;
  const gift = cap.gift === true;
  const on = r.orderLowMinor === r.orderHighMinor
    ? `${gift ? "a gift" : "an order"} of ${money(r.orderLowMinor, cap.currency)}`
    : `${gift ? "gifts" : "orders"} of ${money(r.orderLowMinor, cap.currency)} to ${money(r.orderHighMinor, cap.currency)}`;
  return `${head} (${about} ${percent} on ${on})`;
}

export interface RunningOffer {
  /** Present for an offer with a limit per order (an older api sends none). */
  cap?: OfferCap;
  campaignId: string;
  actionId: string;
  title: string;
  archetype: string;
  state: OfferState;
  startsAt: string | null;
  endsAt: string | null;
  depthPercent: number | null;
  reason?: string;
  /** The offer is being closed: no failure wording. */
  closing?: boolean;
  holdReason?: string;
  /** The hourly sweep retries this held offer by itself. */
  retrying?: boolean;
  can: { ship: boolean; stop: boolean };
  codes: OfferCodes;
  /** Orders the offer brought and the discount it gave (minor units of `currency`). Null = not known, never zero. */
  orders: number | null;
  discountGivenMinor: number | null;
  /** The most the offer may give away, minor units of `currency`. Null = no limit is recorded. */
  spendLimitMinor: number | null;
  currency: string | null;
  /** What the offer's orders sold, at list price before its discount (minor units of `currency`). Null = not known. */
  salesMinor?: number | null;
  /** Sales less the offer's discount, the cost of goods and channel fees. Null = UNKNOWN (see `profitUnknownReason`), never zero for "could not tell". */
  profitMinor?: number | null;
  /** True when a channel or payment fee is out of `profitMinor`; false means "before payment fees". */
  profitFeesIncluded?: boolean;
  /** True when an order of this offer also carried another offer: its sales and profit are counted in full for both, so the figures overlap and must not be added up. */
  overlapsOtherOffers?: boolean;
  profitUnknownReason?: "no_order_lines" | "no_cost" | "refunded_order" | "discount_unknown" | "fees_unknown" | "other_currency" | "too_many_orders" | "not_measured" | null;
}

export interface OffersData {
  waiting: WaitingOfferIdea[];
  offers: RunningOffer[];
  timezone: string | null;
  canDecide: boolean;
  codeWriting: "on" | "stage";
  engineSkip: { reason: EngineSkipReason; day: string } | null;
  /** The Peaks one press of "Get campaign ideas" costs. Null = no price row: not available, never free. */
  campaignIdeasPeaks: number | null;
}

/** The api's answer to a press that came back: `created` ideas, or `created: 0` with a reason and the sentence (nothing found is an answer, not an error). */
export interface CampaignIdeasAnswer {
  created: number;
  types?: string[];
  peaksCharged?: number;
  reason?: string;
  message?: string;
}

export interface ApproveOfferInput {
  id: string;
  reach: OfferReach;
  /** 1 to 9 channels, only with reach "code". */
  codeChannels?: string[];
  /** A changed discount, a whole percentage from 1 to 50. Absent: the idea's own. */
  editedDiscount?: number;
}

export interface AddCodeInput {
  campaignId: string;
  channel: string;
  code?: string;
  usageLimit?: number;
}

// -- the places a code can be for (the api's OFFER_CODE_CHANNELS) --------------------------------

export const CODE_CHANNELS: Array<{ key: string; label: string }> = [
  { key: "whatsapp", label: "WhatsApp" },
  { key: "email", label: "Email" },
  { key: "instagram", label: "Instagram" },
  { key: "facebook", label: "Facebook" },
  { key: "ads", label: "Ads" },
  { key: "gbp", label: "Google listing" },
  { key: "website", label: "Website" },
  { key: "offline", label: "In the shop" },
  { key: "general", label: "Anywhere else" },
];

export function channelLabel(key: string): string {
  return CODE_CHANNELS.find((c) => c.key === key)?.label ?? key;
}

/** "WhatsApp and Email", "WhatsApp, Email and Ads". */
export function listWords(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

// -- tabs -----------------------------------------------------------------------------------------

export type OffersTab = "waiting" | "running" | "campaign" | "ended" | "describe";
export const OFFER_TABS: OffersTab[] = ["waiting", "running", "campaign", "ended", "describe"];

/** The last N days: the Ended tab starts with the last 30 days (COMMERCE_WINDOW_DAYS) and offers the rest on a press. An offer with no known end is kept in. */
export function endedWithin(offers: RunningOffer[], days: number, now: Date = new Date()): RunningOffer[] {
  const from = now.getTime() - days * 86_400_000;
  return offers.filter((o) => {
    if (!o.endsAt) return true;
    const t = Date.parse(o.endsAt);
    return Number.isNaN(t) ? true : t >= from;
  });
}

const ENDED_STATES: ReadonlySet<string> = new Set<OfferState>(["ended", "stopped", "failed"]);

/** Running: everything not over (starting, held, scheduled, live). Ended: ended, stopped and failed. */
export const isEndedOffer = (o: Pick<RunningOffer, "state">): boolean => ENDED_STATES.has(o.state);

export function parseTab(raw: string | null | undefined): OffersTab {
  return OFFER_TABS.find((t) => t === raw) ?? "waiting";
}

/** The campaign recommendation types the merchandiser writes as campaign ideas (api RECOMMENDATION_AGENT). Price types belong to Pricing. */
export const CAMPAIGN_IDEA_TYPES: ReadonlySet<string> = new Set(["trending_boost", "new_arrival_push", "category_revival"]);

// -- sentences ------------------------------------------------------------------------------------

export interface SkipNotice {
  text: string;
  link: { label: string; href: string } | null;
}

/**
 * Why the engine made no ideas, in plain words, with the ONE link that fixes it (Add Peaks, the switch, Billing). A failed check has no link: it
 * retries by itself. A reason this does not know gets the general sentence, never a guess at a fix.
 */
export function skipNotice(reason: string): SkipNotice {
  switch (reason) {
    case "peaks_low":
      return { text: "Peakhour paused this because your Peaks are low. Add Peaks and it picks up again. Nothing was charged.", link: { label: "Add Peaks", href: "/dashboard/peaks" } };
    case "engine_off":
      return { text: "The Offers Engine is switched off, so Peakhour is not looking for new offers. Offers that are already live run to their own end.", link: { label: "Open the switch", href: "/dashboard/commerce/offers#offers-engine" } };
    case "no_plan":
      return { text: "Peakhour paused this because your subscription has ended. Nothing was charged. Choose a subscription to carry on.", link: { label: "Open Billing", href: "/dashboard/settings/billing" } };
    case "unavailable":
      return { text: "Peakhour could not check your settings just now, so it did not run this. Nothing was charged, and it tries again soon.", link: null };
    default:
      return { text: "This is not available right now, so Peakhour did not run it. Nothing was charged.", link: null };
  }
}

/** The ymd of `now` in `timeZone` (UTC when the zone is missing or not valid). */
export function dayIn(now: Date, timeZone: string | null): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: timeZone ?? "UTC", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

/** The notice's headline: "Today's offer ideas were paused." when the skip is today's (the business's day), else the day it was for. */
export function skipHeadline(day: string, now: Date, timeZone: string | null, formatDay: (ymd: string) => string): string {
  return day === dayIn(now, timeZone) ? "Today's offer ideas were paused." : `Offer ideas for ${formatDay(day)} were paused.`;
}

/** "7 days", "1 day", "36 hours", "1 hour"; null when the length is not known. */
export function durationWords(hours: number | null): string | null {
  if (hours === null || !Number.isFinite(hours) || hours <= 0) return null;
  if (hours % 24 === 0) {
    const d = hours / 24;
    return `${d} ${d === 1 ? "day" : "days"}`;
  }
  return `${hours} ${hours === 1 ? "hour" : "hours"}`;
}

/** What one idea cost: the set's charge shared by the ideas in it. Null when nothing was recorded (never zero). */
export function ideaPeaks(idea: Pick<WaitingOfferIdea, "peaksCharged" | "peaksUnits">): number | null {
  if (idea.peaksCharged === null || !Number.isFinite(idea.peaksCharged) || idea.peaksCharged < 0) return null;
  const units = idea.peaksUnits !== null && Number.isFinite(idea.peaksUnits) && idea.peaksUnits >= 1 ? idea.peaksUnits : 1;
  return Math.round((idea.peaksCharged / units) * 100) / 100;
}

/**
 * The line under an idea in the list and its cost row. `format` is the locale's number format.
 * Not recorded says so; a recorded charge of nothing says nothing was charged. Never "free", never a guess.
 */
export function ideaCostWords(idea: Pick<WaitingOfferIdea, "peaksCharged" | "peaksUnits">, format: (n: number) => string): string {
  const p = ideaPeaks(idea);
  if (p === null) return "Cost not recorded";
  if (p === 0) return "No Peaks charged";
  return `${format(p)} ${p === 1 ? "Peak" : "Peaks"}`;
}

export const WHY_CODE_OFF_STORE = "This store can't take discount codes. The offer can still run automatically.";
export const WHY_CODE_OFF_STAGE = "Writing codes into your store is not switched on yet. The offer can still run automatically.";

/** Why "With a code" is greyed out, or null when it can be chosen. */
export function codeOffReason(idea: Pick<WaitingOfferIdea, "canCode">, codeWriting: "on" | "stage"): string | null {
  if (!idea.canCode) return WHY_CODE_OFF_STORE;
  if (codeWriting !== "on") return WHY_CODE_OFF_STAGE;
  return null;
}

/** The word for an offer's state, with the date it starts or ends (already formatted) when there is one. */
export function stateWords(o: Pick<RunningOffer, "state">): string {
  switch (o.state) {
    case "live":
      return "Running";
    case "scheduled":
      return "Starts later";
    case "pending":
      return "Starting";
    case "held":
      return "Waiting to start";
    case "ended":
      return "Ended";
    case "stopped":
      return "Stopped";
    case "failed":
      return "Could not start";
    default:
      return "In progress";
  }
}

export type OfferTone = "ok" | "info" | "med" | "high" | "crit";
export function stateTone(state: string): OfferTone {
  if (state === "live") return "ok";
  if (state === "scheduled" || state === "pending") return "info";
  if (state === "held") return "high";
  if (state === "failed") return "crit";
  return "med";
}

/** A code's own state in words; "live" and "active" are the normal case and say nothing. */
export function codeStateWords(c: Pick<OfferCode, "state" | "endedReason">): string | null {
  if (c.state === "live" || c.state === "active") return null;
  const word = c.state.replace(/_/g, " ");
  return c.endedReason ? `${word}: ${c.endedReason.replace(/_/g, " ")}` : word;
}

/** A code a merchant typed: capital letters and numbers, 4 to 20 long (the api's rule, said up front). */
export function validOwnCode(code: string): boolean {
  return /^[A-Z0-9]{4,20}$/.test(code);
}

// -- what a refusal says --------------------------------------------------------------------------

function codeOf(e: unknown): string | null {
  const c = (e as { code?: unknown } | null)?.code;
  return typeof c === "string" ? c : null;
}
const statusOf = (e: unknown): number | null => {
  const s = (e as { status?: unknown } | null)?.status;
  return typeof s === "number" ? s : null;
};
const messageOf = (e: unknown): string | null => {
  const m = (e as { message?: unknown } | null)?.message;
  return typeof m === "string" && m.trim() ? m : null;
};

export const OWNER_OR_ADMIN = "Only an owner or admin can start, stop or add a code to an offer.";

/** An approve that was refused. The api's own sentence for a withdrawn idea or a store that cannot code; the shared sentences for the rest. */
export function offerApproveFailure(e: unknown): string {
  const code = codeOf(e);
  if ((code === "WITHDRAWN" || code === "CHANNEL_CANNOT_CODE") && messageOf(e)) return messageOf(e)!;
  return approvalFailure(e);
}

/** A stop or an add-code that was refused: 401/402/403/409/503 in plain words, the api's sentence where it wrote one for the merchant. */
export function offerActionFailure(e: unknown, what: "stop" | "add"): string {
  const status = statusOf(e);
  const code = codeOf(e);
  if (status === 403 || code === "NOT_AUTHORISED" || code === "FORBIDDEN") return OWNER_OR_ADMIN;
  if (status === 401) return "You have been signed out. Sign in again, then try once more.";
  if (status === 402) return "This needs Peaks or a subscription that is not available right now. Nothing was changed.";
  if (status === 503) return "Your store could not be reached just now. Nothing was changed. Try again in a moment.";
  if (status === 404) return "That offer was not found. The list will refresh.";
  if ((status === 409 || status === 422 || code === "CONFLICT" || code === "BAD_REQUEST") && messageOf(e)) return messageOf(e)!;
  if (status !== null && status >= 400 && status < 500) return what === "stop" ? "This offer could not be stopped, and nothing was changed." : "This code could not be added, and nothing was changed.";
  return what === "stop" ? "We could not stop this offer just now. Try again." : "We could not add this code just now. Try again.";
}

/** The toast after adding a code: the api's sentence, else a plain one. */
export function addCodeMessage(answer: unknown): string {
  const m = (answer as { message?: unknown } | null)?.message;
  return typeof m === "string" && m.trim() ? m : "Code added.";
}


// -- Get campaign ideas ----------------------------------------------------------------------------

export interface IdeasNotice {
  tone: "ok" | "info" | "problem";
  text: string;
  link: { label: string; href: string } | null;
}

/** What a press that came back says. A set that was written says how many; "nothing found" says why, in the api's own sentence. */
export function ideasAnswerNotice(a: CampaignIdeasAnswer): IdeasNotice {
  if (a.created > 0) return { tone: "ok", text: `${a.created} ${a.created === 1 ? "campaign idea" : "campaign ideas"} written. They are in Campaign ideas.`, link: null };
  return { tone: "info", text: a.message?.trim() || "Peakhour found nothing new to build a campaign around right now. Nothing was charged.", link: null };
}

/**
 * A press that was refused or failed, by the api's typed code, in plain words with the one link that fixes it. A refusal made no model call.
 * 403 is a viewer; the api sentence is used where it wrote one for the merchant.
 */
export function ideasFailureNotice(e: unknown): IdeasNotice {
  const code = codeOf(e);
  const status = statusOf(e);
  const said = messageOf(e);
  switch (code) {
    case "PEAKS_LOW":
      return { tone: "problem", text: said ?? "Your Peaks are low, so nothing was written. Nothing was charged.", link: { label: "Add Peaks", href: "/dashboard/peaks" } };
    case "NO_PLAN":
      return { tone: "problem", text: said ?? "Your subscription has ended, so nothing was written. Nothing was charged.", link: { label: "Open Billing", href: "/dashboard/settings/billing" } };
    case "ENGINE_OFF":
      return { tone: "problem", text: said ?? "The Offers Engine is switched off, so nothing was written.", link: { label: "Open the switch", href: "/dashboard/commerce/offers#offers-engine" } };
    case "NO_PRICE":
      return { tone: "problem", text: "Campaign ideas are not available right now, so Peakhour did not run them. Nothing was charged.", link: null };
    case "CHECK_FAILED":
      return { tone: "problem", text: "Peakhour could not check your settings just now, so it did not run this. Nothing was charged. Try again in a moment.", link: null };
    case "ALREADY_RUNNING":
      return { tone: "info", text: "Peakhour is already writing campaign ideas for this store. They appear here in a moment.", link: null };
    case "NOT_READY":
      return { tone: "info", text: said ?? "Peakhour is still setting your store up. Try again in a few minutes.", link: null };
    case "CREDITS_EXHAUSTED":
      return { tone: "problem", text: "Your Peaks are used up, so nothing was written. Nothing was charged.", link: { label: "Add Peaks", href: "/dashboard/peaks" } };
    case "FAILED":
      return { tone: "problem", text: said ?? "Peakhour couldn't write campaign ideas just now. Try again shortly.", link: null };
    default:
  }
  if (status === 403 || code === "FORBIDDEN" || code === "NOT_AUTHORISED") return { tone: "problem", text: "Only an editor, admin or owner can ask for campaign ideas.", link: null };
  if (status === 401) return { tone: "problem", text: "You have been signed out. Sign in again, then try once more.", link: null };
  return { tone: "problem", text: "We could not write campaign ideas just now. Try again in a moment.", link: null };
}

/** The Peaks line for the button, or why there is no price. Null price means no rate-card row: the press is not offered. */
export const IDEAS_NOT_AVAILABLE = "Campaign ideas are not available right now.";

/**
 * Sales and profit after the offer's discount, in words. ★PROFIT IS UNKNOWN, NEVER ZERO, when any counted line has no cost: the api sends null and a reason, and the screen says what to do about it.
 * "Before payment fees" is said whenever no channel or payment fee is inside the figure.
 */
export function salesProfitWords(
  o: Pick<RunningOffer, "salesMinor" | "profitMinor" | "profitFeesIncluded" | "profitUnknownReason" | "currency" | "overlapsOtherOffers">,
  money: (minor: number, currency: string | null) => string,
): { sales: string; profit: string; profitNote: string | null; overlapNote?: string } {
  const sales = typeof o.salesMinor === "number" ? money(o.salesMinor, o.currency) : "Not known yet";
  const overlap = o.overlapsOtherOffers ? { overlapNote: "Some orders also carried another offer, so this overlaps with it. Do not add the offers up." } : {};
  if (typeof o.profitMinor === "number") return { sales, profit: money(o.profitMinor, o.currency), profitNote: o.profitFeesIncluded ? null : "Before payment fees", ...overlap };
  const why: Record<string, string> = {
    no_cost: "Add what your products cost to see this",
    fees_unknown: "Your channel fees are not set up yet",
    refunded_order: "Some orders were part refunded",
    no_order_lines: "Some orders have no item detail yet",
    discount_unknown: "Some orders have no discount amount yet",
    other_currency: "Some orders are in another currency",
    too_many_orders: "This offer has too many orders to add up here",
    not_measured: "Not measured yet: some orders are not matched to this offer",
  };
  return { sales, profit: "Not known yet", profitNote: (o.profitUnknownReason && why[o.profitUnknownReason]) || null, ...overlap };
}


// -- a waiting idea's detail ---------------------------------------------------------------------------

const trim1 = (n: number): string => String(Math.round(n * 10) / 10);

/** The days a run covers, counting the start day and the last day, in the person's own locale and order ("9-15 Dec" or "Dec 9 - 15"), on the STORE'S time zone. ★NO ZONE (or one the browser does not know) IS NO DAYS: null, never the browser's own zone (owner 2026-12-23). */
export function runDaysWords(start: Date, hours: number | null, timeZone: string | null, locale?: string): string | null {
  if (hours === null || !Number.isFinite(hours) || hours <= 0 || !timeZone) return null;
  const last = new Date(start.getTime() + hours * 3_600_000 - 60_000);
  try {
    return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone }).formatRange(start, last);
  } catch {
    return null;
  }
}

/** "Margin after the discount 36%, above your 35% floor". A margin under the floor says so and that Approve will refuse. `null` figures say nothing: never a made-up margin. */
export function marginWords(m: { marginPct: number; floorPct: number; belowFloor?: boolean; refusing?: { title: string } } | null, beforePaymentFees = false): string | null {
  if (!m || !Number.isFinite(m.marginPct) || !Number.isFinite(m.floorPct)) return null;
  const under = m.belowFloor ?? m.marginPct < m.floorPct;
  const base = `${m.refusing ? `Margin on ${m.refusing.title} after the discount` : "Margin after the discount"} ${trim1(m.marginPct)}%, ${under ? "under" : "above"} your ${trim1(m.floorPct)}% floor`;
  const tail = under ? ". Approve would refuse it" : beforePaymentFees ? ", before payment fees" : "";
  return `${base}${tail}`;
}

export interface OtherDiscounts {
  state: "checking" | "failed" | "not_checked" | "none" | "overlap" | "clash";
  tone: "ok" | "info" | "med" | "crit" | null;
  pill: string | null;
  text: string;
}

export const NO_CLASH_TEXT = "None in your store covers this product. If one did and the two together went under your floor, Approve would wait until you stop one.";

/** The "Other discounts" row, from the check: checking, failed, not checked, no clash, an overlap Shopify settles, or a clash that holds Approve back. */
export function otherDiscounts(c: { isPending: boolean; isError: boolean; data: IdeaCheck | undefined }): OtherDiscounts {
  if (c.data === undefined) {
    if (c.isError) return { state: "failed", tone: "med", pill: "Not checked", text: "Peakhour could not check your store's discounts just now. Nothing was changed." };
    return { state: "checking", tone: null, pill: null, text: "Checking your store's discounts…" };
  }
  const d = c.data;
  if (d.blocked) return { state: "clash", tone: "crit", pill: "Clash", text: `${d.blocked.replace(/\s*Nothing was saved\.?$/, "")} Approve waits until you stop one of them.` };
  if (d.conflicts === null) return { state: "not_checked", tone: "med", pill: "Not checked", text: "Your store's discounts were not read, because this offer cannot be set up as asked." };
  if (d.conflicts.state === "not_checked") return { state: "not_checked", tone: "med", pill: "Not checked", text: (d.conflicts.reason === "rate_limited" ? "You have checked a lot just now. Wait a minute, then check again." : "Peakhour could not read your store's discounts just now, so it can't say if one clashes. Try again to check.") };
  const items = d.conflicts.items;
  if (items.length === 0) return { state: "none", tone: "ok", pill: "No clash", text: NO_CLASH_TEXT };
  const names = listWords(items.map((i) => `"${i.title}"`));
  const more = d.conflicts.more > 0 ? ` and ${d.conflicts.more} more` : "";
  const together = items.some((i) => i.combines === true);
  return {
    state: "overlap",
    tone: "info",
    pill: "Overlaps",
    text: together
      ? `${names}${more} also covers this product and can stack with it. Peakhour checks the two together against your floor before it starts.`
      : `${names}${more} also covers this product. Shopify applies the better of the two, so this offer may not show for those shoppers.`,
  };
}
