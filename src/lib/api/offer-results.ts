import { fmtNum } from "@/lib/number-format";
import type { OfferCap } from "@/lib/api/commerce-offers";

/**
 * OF-5: the "Offer results" screen (Commerce > Offers > Offer results, approved 2026-12-23). Typed adapter for `GET /v1/commerce/offers/:campaignId/results` (peakhour-api
 * `services/commerce/offer-results.ts`, the SAME read the Shopify app's Promotion page uses). Pure: the shapes, the path and every sentence the screen says.
 *
 * ★A figure the api did not state is `null` and the screen says "Not known"; a failed read is an error with a retry, never zeros. ★NOTHING HERE IS WORKED OUT: the percentages, the before figures and the days all come
 * from the api, so the Console and the Shopify app can never disagree. ★FREE TO VIEW: no Peaks anywhere on this screen.
 */

export const offerResultsPath = (campaignId: string): string => `/v1/commerce/offers/${encodeURIComponent(campaignId)}/results`;

export type OfferResultsState = "live" | "scheduled" | "waiting_measure" | "measured" | "unmeasurable";

/** The tiles: the orders and sales that USED this offer (the Running cards' definition). No comparison here: see `OwnProductsCompare`. */
export interface OfferResultsFigures {
  orders: { value: number | null };
  sales: { valueMinor: number | null };
  discount: { valueMinor: number | null; spendLimitMinor: number | null; usedPct: number | null };
  profit: { valueMinor: number | null; unknownReason: string | null; feesIncluded: boolean };
}

/** Your products' orders, now vs before: ALL orders holding the offer's own products, in the offer's window against the window of the same length right before it. One definition on both sides. */
export interface OwnProductsCompare {
  orders: { now: number; before: number; changePct: number | null };
  sales: { nowMinor: number | null; beforeMinor: number | null; changePct: number | null };
  profit: { nowMinor: number | null; beforeMinor: number | null; changePct: number | null };
}

export interface OfferResultsDay {
  /** The business's calendar day, YYYY-MM-DD. */
  day: string;
  offerOrders: number | null;
  beforeOrders: number | null;
}

export interface OfferTestView {
  kind: "pair" | "spend_goal";
  verdict: "running" | "worked" | "did_not_work" | "not_enough_orders" | null;
  reason: string | null;
  comparison: string | null;
  result: { measurable: boolean; extraOrdersLow: number | null; extraOrdersHigh: number | null; currency: string | null; netLowMinor: number | null; netHighMinor: number | null; beforePaymentFees: boolean } | null;
}

export interface OfferResults {
  campaignId: string;
  title: string;
  state: OfferResultsState;
  status: "live" | "scheduled" | "ended";
  stopped: boolean;
  timezone: string;
  currency: string | null;
  startsAt: string | null;
  endsAt: string | null;
  endedAt: string | null;
  dayOf: { day: number; of: number } | null;
  products: Array<{ productId: string; title: string | null }>;
  audience: { customerType: "first_time" | "returning" | null; other: boolean };
  reach: "automatic" | "code";
  /** Present for an offer with a limit per order (an older api sends none). */
  cap?: OfferCap;
  codes: Array<{ code: string; orders: number }> | null;
  figures: OfferResultsFigures | null;
  paymentFeeSettable: boolean;
  costMissing: { missing: number; total: number } | null;
  /** Null when it could not be counted (too many orders to read). */
  overlapOrders: number | null;
  /** Your products' orders, now vs before. Null when not available (see compareUnavailable). */
  compare: OwnProductsCompare | null;
  before: { from: string; to: string; firstDay: string; lastDay: string; days: number; shortHistoryDays: number | null } | null;
  compareUnavailable: "too_many_orders" | "no_products" | null;
  days: OfferResultsDay[];
  daysSoFar: number;
  measured: { measuredAt: string | null; currency: string; orders: number; revenueMinor: number; discountMinor: number | null; pendingOrders: number; partiallyRefundedOrders: number } | null;
  waiting: { dueAt: string | null; day: number; of: number } | null;
  unmeasurable: { reason: string; sentence: string } | null;
  test: OfferTestView | null;
  updatedAt: string;
}

/** The payment fee setting (OF-6 builds the card with id `payment-fee`); the link is shown only where the fee is a setting (a direct storefront). */
export const PAYMENT_FEE_HREF = "/dashboard/commerce/pricing#payment-fee";

export const NOT_KNOWN = "Not known";

/** "6 Dec" from a YYYY-MM-DD business day (the day is already the business's: no zone maths in the browser). */
export function dayWords(ymd: string, locale?: string): string {
  const d = new Date(`${ymd}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) return ymd;
  return d.toLocaleDateString(locale, { day: "numeric", month: "short", timeZone: "UTC" });
}

/** "6 to 12 Dec", "28 Nov to 2 Dec", "6 Dec" for a one-day range; the days are the business's own (YYYY-MM-DD). */
export function rangeWords(first: string, last: string, locale?: string): string {
  if (first === last) return dayWords(first, locale);
  const a = new Date(`${first}T00:00:00.000Z`);
  const b = new Date(`${last}T00:00:00.000Z`);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return `${first} to ${last}`;
  const sameMonth = a.getUTCFullYear() === b.getUTCFullYear() && a.getUTCMonth() === b.getUTCMonth();
  const left = sameMonth ? a.toLocaleDateString(locale, { day: "numeric", timeZone: "UTC" }) : dayWords(first, locale);
  return `${left} to ${dayWords(last, locale)}`;
}

/** The zone as a plain name ("India Standard Time"); the zone's own id when the browser cannot name it. */
export function zoneName(zone: string, locale?: string): string {
  try {
    return new Intl.DateTimeFormat(locale, { timeZone: zone, timeZoneName: "long" }).formatToParts(new Date()).find((p) => p.type === "timeZoneName")?.value ?? zone;
  } catch {
    return zone;
  }
}

/** The offer's days as the header says them (the days it ran so far to its last day), "" before it has any. */
export function offerRange(r: Pick<OfferResults, "days">, locale?: string): string {
  return r.days.length === 0 ? "" : rangeWords(r.days[0]!.day, r.days[r.days.length - 1]!.day, locale);
}

export const STATUS_WORDS: Record<OfferResults["status"], string> = { live: "Live", scheduled: "Scheduled", ended: "Ended" };
export const STATUS_TONE: Record<OfferResults["status"], "ok" | "med" | "info"> = { live: "ok", scheduled: "info", ended: "med" };

export function audienceWords(a: OfferResults["audience"]): string {
  if (a.customerType === "first_time") return "First-time shoppers";
  if (a.customerType === "returning") return "Shoppers who ordered before";
  return a.other ? "Selected shoppers" : "All shoppers";
}

export function howWords(r: Pick<OfferResults, "reach" | "codes">): string {
  if (r.reach !== "code") return "Automatic at checkout";
  const codes = (r.codes ?? []).map((c) => c.code);
  return codes.length === 0 ? "With codes" : `With ${codes.length === 1 ? "code" : "codes"} ${codes.length > 2 ? `${codes.slice(0, -1).join(", ")} and ${codes[codes.length - 1]}` : codes.join(" and ")}`;
}

export function productsWords(r: Pick<OfferResults, "products">): string {
  const names = r.products.map((p) => p.title).filter((t): t is string => !!t);
  if (names.length === 0) return r.products.length > 0 ? `${fmtNum(r.products.length)} ${r.products.length === 1 ? "product" : "products"}` : "";
  return names.length <= 2 ? names.join(" and ") : `${names[0]} and ${fmtNum(names.length - 1)} more`;
}

/** "+121%", "-15%", "no change": the api's own whole percent, signed. Nothing when before is 0 or not known. */
export function pctWords(changePct: number | null): string | null {
  if (changePct === null) return null;
  if (changePct === 0) return "no change";
  return `${changePct > 0 ? "+" : "-"}${fmtNum(Math.abs(changePct))}%`;
}

/**
 * The line under a tile for the comparison, always saying WHICH orders it is about: "Orders of these products: 31 · 14 the same days before (+121%)". `now` and `before` are the figures already worded
 * ("31", "₹2,300"), or null when not known; `beforeNone` is a real nothing before ("none the same days before"); `kind` is "Orders", "Sales" or "Profit".
 */
export function compareNote(kind: "Orders" | "Sales" | "Profit", now: string | null, before: string | null, beforeNone: boolean, changePct: number | null): string {
  const head = `${kind} of these products: ${now ?? "not known"}`;
  if (beforeNone) return `${head} · none the same days before`;
  if (before === null) return `${head} · not known the same days before`;
  const pct = pctWords(changePct);
  return `${head} · ${before} the same days before${pct ? ` (${pct})` : ""}`;
}

/** Why the profit is not known, in words (the Running card's own sentences, one definition). */
export const PROFIT_WHY: Record<string, string> = {
  no_cost: "Add what your products cost to see this",
  fees_unknown: "Your channel fees are not set up yet",
  refunded_order: "Some orders were part refunded",
  no_order_lines: "Some orders have no item detail yet",
  discount_unknown: "Some orders have no discount amount yet",
  other_currency: "Some orders are in another currency",
  too_many_orders: "This offer has too many orders to add up here",
  not_measured: "Not measured yet: some orders are not matched to this offer",
};

export function costMissingWords(c: NonNullable<OfferResults["costMissing"]>): string {
  if (c.missing === 0) return "Some products in these orders have no cost yet";
  return `${fmtNum(c.missing)} of the ${fmtNum(c.total)} ${c.total === 1 ? "product" : "products"} in this offer ${c.missing === 1 ? "has" : "have"} no cost yet`;
}

/** The sentence under the Results heading: when it was read, what it is compared with. */
/** Said when the daily view and the comparison cannot be stated (too many orders to read one by one). */
export const DAILY_NOT_AVAILABLE = "There are too many orders to compare here, so the daily view is not available.";

export function comparedWords(r: OfferResults, locale?: string): string {
  const live = r.state === "live";
  const k = r.daysSoFar;
  const days = k === 1 ? "day" : `${fmtNum(k)} days`;
  if (!r.before) {
    return r.compareUnavailable === "too_many_orders" ? DAILY_NOT_AVAILABLE : "We could not tell which products to compare with, so there is no before.";
  }
  const range = rangeWords(r.before.firstDay, r.before.lastDay, locale);
  const short = r.before.shortHistoryDays !== null ? ` Your store has only ${r.before.shortHistoryDays === 0 ? "no earlier orders" : `${fmtNum(r.before.shortHistoryDays)} ${r.before.shortHistoryDays === 1 ? "day" : "days"} of orders`} before this offer, so the comparison is shorter than the offer.` : "";
  return `${live ? "Figures so far" : "Figures for the whole offer"}. Compared with the same ${days} before it started (${range}), for orders of the same products.${short}`;
}

export function overlapWords(r: Pick<OfferResults, "overlapOrders" | "figures">): string | null {
  const n = r.overlapOrders;
  const total = r.figures?.orders.value;
  if (n === null || n <= 0 || typeof total !== "number") return null;
  return `${fmtNum(n)} of the ${fmtNum(total)} orders also used another offer. They count for each offer.`;
}

export function codesWords(r: Pick<OfferResults, "codes">): string | null {
  const c = r.codes ?? [];
  return c.length === 0 ? null : `By code: ${c.map((x) => `${x.code} ${fmtNum(x.orders)} ${x.orders === 1 ? "order" : "orders"}`).join(" · ")}`;
}

/** The measured block's sentence on why it can be lower than the live figures; null when nothing was left out. */
export function measuredLeftOut(m: NonNullable<OfferResults["measured"]>): string | null {
  const parts: string[] = [];
  if (m.pendingOrders > 0) parts.push(`${fmtNum(m.pendingOrders)} cash-on-delivery ${m.pendingOrders === 1 ? "order was" : "orders were"} not paid by then, so ${m.pendingOrders === 1 ? "it is" : "they are"} left out`);
  if (m.partiallyRefundedOrders > 0) parts.push(`${fmtNum(m.partiallyRefundedOrders)} ${m.partiallyRefundedOrders === 1 ? "order was" : "orders were"} partly refunded, and that is not taken out`);
  return parts.length === 0 ? null : `${parts.join(". ")}. That is why these can differ from the figures above.`;
}

export const TEST_WORDS: Record<NonNullable<OfferTestView["verdict"]>, { text: string; tone: "ok" | "crit" | "med" | "info" }> = {
  worked: { text: "It worked", tone: "ok" },
  did_not_work: { text: "It did not work", tone: "crit" },
  not_enough_orders: { text: "Not enough orders yet", tone: "med" },
  running: { text: "Still running", tone: "info" },
};

export const HOW_WE_COUNT = [
  "Orders that used this discount. An order with two offers counts for each.",
  "Before is the same products over the same number of days right before the offer started.",
  "Cash-on-delivery orders not yet paid are left out of the measured result. Refunds are not taken out.",
] as const;
