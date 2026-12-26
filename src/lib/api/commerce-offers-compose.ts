import { ApiError } from "@/lib/api";

/**
 * "Describe your own offer" (`/v1/commerce/offers/compose*`, peakhour-api routes/commerce/offers-compose.ts): the Shopify app's composer engine under the signed-in session. Pure: the api's answer types and the
 * sentences a screen shows for them. ★The preview's margin, clashes and Peaks price are the api's; nothing here computes a number.
 */

export interface ComposePreviewProduct {
  /** E3: the cost of the unit `keepMinor` is said about; null or absent when not wholly known. */
  costMinor?: number | null;
  /** E3: kept on ONE unit at the offer price; negative = a loss. Null = not known (never 0); absent on an older api. Never derived from price minus cost. */
  keepMinor?: number | null;
  /** E3: present when `keepMinor` and the margin belong to another option than the one whose price the row shows. */
  keepOption?: { title: string | null; priceMinor: number; finalPriceMinor: number } | null;
  id: string;
  title: string;
  priceMinor: number;
  currency: string;
  /** Margin after the discount, percent of the discounted price. ★null when no complete figure could be worked out (no cost, or an option without one): said as "Not known", never 0%. */
  marginAfterPct: number | null;
  perUnitGivenAwayMinor: number;
  finalPriceMinor: number | null;
}
export interface ComposeConflictItem {
  id: string;
  title: string;
  method: "automatic" | "code";
  endsAt: string | null;
  scope: "these_products" | "whole_order" | "unknown";
  combines: boolean | null;
}
export type ComposeConflicts = { state: "checked"; items: ComposeConflictItem[]; more?: number; ids?: string[] } | { state: "not_checked" };
export interface ComposePrice {
  /** false: the offer cannot be priced just now (approve answers 503 PRICE_UNAVAILABLE). */
  available?: boolean;
  peaks: number | null;
  free: boolean;
  token: string | null;
  expiresAt: number | null;
}
export interface OfferTerms {
  currency?: string;
  spendThresholdMinor?: number | null;
  buyQuantity?: number | null;
  volumeQuantity?: number | null;
  capMinor?: number | null;
  gift?: { title: string; quantity: number } | null;
  products?: { scope: "all" | "some"; count: number; names: string[]; sentence: string };
  customers?: { sentence: string };
  method?: "automatic" | "code" | "both";
  methodSentence?: string;
  startsAt?: string | null;
  endsAt?: string | null;
  whenSentence?: string;
  discount?: { sentence: string; perOrderCapMinor: number | null; budgetMinor: number | null; currency: string; capSentence: string | null; budgetSentence: string | null; };
}

/** The offer's total limit (owner 2026-12-24) and what it was worked out from. Absent on a spend goal and on an older api. Money is minor units of the store currency. */
export interface ComposeSpend {
  limitMinor: number;
  limitSource: "default" | "merchant";
  minMinor: number;
  maxMinor: number;
  fullDiscountPerOrderMinor: number;
  saverRange: { fromMinor: number; toMinor: number };
  expectedOrders: number;
  basis: "products" | "store";
  expectedGiveAwayMinor: number;
  ordersCovered: number;
  freeMinor: number;
  budgetTotalMinor: number;
  sentence: string;
}
/** One product that needs approving. `marginPct: null` = cost missing; `keepMinor < 0` = a loss; else under `floorPct`. `costMissing` with a figure: the figure is the worst over the costs that are known. */
export interface MarginWarningProduct {
  /** E3: the cost of the unit `keepMinor` is said about; null or absent when not wholly known. */
  costMinor?: number | null;
  productId: string;
  title: string;
  marginPct: number | null;
  costMissing?: true;
  priceMinor?: number;
  offerPriceMinor?: number;
  keepMinor?: number;
  detail: string;
}
export interface MarginWarning {
  floorPct: number;
  products: MarginWarningProduct[];
}
/** An over-budget refusal's figures: the "raise" figures are NEW TOTALS to send back as `raiseBudgetToMinor`. */
export interface OverBudget {
  freeMinor: number;
  oneOrderMinor: number;
  totalMinor: number;
  raiseToOneMinor: number;
  raiseToThreeMinor: number;
  canRaise: boolean;
}

export interface ComposePreview {
  type: "offer_preview";
  /** E3: true = no payment or channel fee is in any profit figure, so it is said. Absent on an older api: not said. */
  beforePaymentFees?: boolean;
  spend?: ComposeSpend;
  marginWarning?: MarginWarning;
  sessionId: string;
  title: string;
  subtitle: string;
  depthPercent: number;
  window: { startsAt: string | null; endsAt: string | null; durationHours: number; read: string | null };
  products: ComposePreviewProduct[];
  dropped: Array<{ id: string; title: string; detail: string }>;
  lines?: Record<string, string | string[] | null | undefined>;
  /** `percent_off` (a plain percentage), `volume_tier`, `bundle`, `order_goal` or `bogo`. */
  offerKind?: string;
  /** SO6: what the offer covers, in the api's own sentences (built once so every channel says the same). Older fields stay optional; render nothing when `products` etc. are absent. */
  terms?: OfferTerms;
  /** How the cap came about: `derived` (set from the budget) or `none` (no cash limit) are always said in the header. */
  capSource?: "merchant" | "derived" | "none";
  whereShown?: { label: string | null; lines: string[] };
  conditions?: string[];
  limits?: { deepestDiscountPct: number; lowestMarginPct: number };
  price: ComposePrice;
  shopifyConflicts?: ComposeConflicts;
}
/** E3: a product group chip (GET offers/compose/groups). `id` is opaque: sent back unchanged. */
export interface ComposeGroup {
  id: string;
  kind: "product_type" | "collection";
  label: string;
  productCount: number;
  /** More products than one offer takes (the response's `maxProducts`): shown, not selectable. */
  tooLarge?: boolean;
}
export interface ComposeRefine {
  depth: { current: number; cap: number; options: number[] };
  window: { options: Array<{ hours: number; label: string }> };
  products: Array<{ id: string; title: string; included: boolean; sourceProductId?: string }>;
  editsLeft: number;
  current?: { capMinor?: number | null; spendLimitMinor?: number | null };
  /** How a product is added: store product ids as `addProductIds`, at most `max` a call. Absent on an older api. */
  addProducts?: { accepts: "addProductIds"; max: number };
}
export type ComposeAnswer =
  | { kind: "ask"; sessionId: string; ask: string }
  | { kind: "choose"; sessionId: string; message: string; choose: Array<{ label: string; id: string; detail?: string }> }
  | { kind: "refused"; sessionId: string; code: string; message: string; /** A "no paid orders" refusal: the merchant can set their own offer budget (`canEditOwnBudget` says whether THIS user may; else ask the owner). */ canSetOwnBudget?: boolean; canEditOwnBudget?: boolean; storeCurrency?: string; budget?: OverBudget }
  | { kind: "preview"; sessionId: string; preview: ComposePreview; refine: ComposeRefine; notes?: string[] };

export interface ComposeBlockers {
  canDescribe: boolean;
  blockers: Array<{ code: string; sentence: string }>;
  checkFailed?: boolean;
}
export interface ComposeApproved {
  /** The start's own flag (never true when the start was refused). An older api sends `true` with no `start`. */
  approved: boolean;
  charged?: boolean;
  peaks?: number | null;
  title?: string;
  /**
   * SO1: what the one press did after the offer was written. Only `start.approved === true` means it was approved and started; otherwise `message` says why and `status` says where the offer
   * stands (`pending`: waiting for your OK; `approved`: approved but not set up, see Promotions; `rejected`, `expired`). `starting`: another press is starting it right now.
   * `codesPending`: the discount is still being created, so its codes are not known yet. Absent on an older api.
   */
  start?: { approved?: boolean; message?: string; status?: "pending" | "approved" | "rejected" | "expired"; starting?: boolean; codesPending?: boolean; /** SO6: the session's charge was taken (first press, and every resume). Never a price on the retry once true. */ charged?: boolean; shipPending?: boolean; /** SO6: Shopify has not confirmed yet (pending ship, codes pending, or a row-status-only answer). */ settingUp?: boolean; /** SO6: the offer this start created; the Live rule matches the polled offer by it. */ campaignId?: string; /** SO6: where the offer really is. When present it alone decides Live / Scheduled / Setting up; the older flags are fallbacks only when it is absent. */ liveState?: "live" | "scheduled" | "setting_up" | "not_live" | "completed"; /** The saved row a Discard declines (`start.recommendationId`; an action id is not a recommendation id). */ recommendationId?: string; /** SO6: a not_live answer the hourly sweep will retry by itself; the api's message is shown. */ retrying?: boolean };
  /** A retry that finished an offer written earlier: nothing was charged by this press. */
  alreadySaved?: boolean;
}

export interface ComposeRefineInput {
  sessionId: string;
  depthPercent?: number;
  durationHours?: number;
  excludeProductIds?: string[];
  restoreProductIds?: string[];
  /** Store product ids to put into the offer. */
  addProductIds?: string[];
  /** A date range in words ("2026-12-28 to 2027-01-02"), read in the store's time zone. */
  windowWords?: string;
  /** null = back to Peakhour's figure. */
  spendLimitMinor?: number | null;
  /** The most off one order; null = no limit. */
  capMinor?: number | null;
  /** Shows the preview against this budget; not saved until approve, so it is sent again on every refine and on approve. */
  raiseBudgetToMinor?: number;
}

/** SO6: the five rows of "What this offer covers", from the api's sentences. Null when the api sent no terms (older api): nothing is shown. */
export function termsRows(p: ComposePreview): Array<{ key: string; label: string; lines: string[] }> | null {
  const t = p.terms;
  if (!t) return null;
  // each row stands on its own field (a BOGO may carry no discount sentence); null only when no row remains
  const rows: Array<{ key: string; label: string; lines: string[] }> = [];
  if (t.products?.sentence) rows.push({ key: "products", label: "Products", lines: [t.products.sentence] });
  if (t.customers?.sentence) rows.push({ key: "customers", label: "Customers", lines: [t.customers.sentence] });
  if (t.methodSentence) rows.push({ key: "method", label: "How it applies", lines: [t.methodSentence] });
  if (t.whenSentence) rows.push({ key: "when", label: "When", lines: [t.whenSentence] });
  if (t.discount) {
    const lines = [t.discount.sentence, t.discount.capSentence, t.discount.budgetSentence].filter((x): x is string => typeof x === "string" && x !== "");
    if (lines.length > 0) rows.push({ key: "cost", label: "What it costs you", lines });
  }
  return rows.length > 0 ? rows : null;
}

/** SO6: has this session already been paid for? True when the api says so (`start.charged`) or when THIS press charged (top-level `charged`). A resume with neither field stays neutral. */
export function alreadyPaid(r: Pick<ComposeApproved, "charged" | "alreadySaved" | "start">): boolean {
  // a session counts as paid only when the api says so (`start.charged`) or THIS press charged; a resume with neither field stays neutral ("Trying again costs no Peaks.")
  return r.start?.charged === true || r.charged === true;
}

/** SO6: the Live rule. An offer is only Live when the offer state says so; a start whose discount is still being created is "setting up". */
export function startedPending(r: Pick<ComposeApproved, "start">): boolean {
  if (r.start?.liveState) return r.start.liveState === "setting_up";
  return r.start?.codesPending === true || r.start?.shipPending === true || r.start?.settingUp === true;
}

/** The ids of every store discount shown beside the preview: sent back at approval so a NEW overlap is caught. */
export function seenConflictIds(c: ComposeConflicts | undefined): string[] {
  return c?.state === "checked" ? (c.ids ?? c.items.map((i) => i.id)) : [];
}

/** The api's own sentences for the offer, so a bogo, a bundle, a volume offer and an order goal are each described as what they are, never as "N% off N products". */
export function offerSentences(p: ComposePreview): { what: string; window: string | null; cap: string | null; where: string[] } {
  const line = (k: string): string | null => {
    const v = p.lines?.[k];
    return typeof v === "string" && v.trim() !== "" ? v : null;
  };
  return {
    what: line("what") ?? `${p.title}: ${p.depthPercent}% off`,
    window: line("windowLine") ?? p.window.read,
    cap: line("capLine"),
    where: p.whereShown?.lines ?? [],
  };
}

/** What a clash is, in a line: "Winter sale (automatic, ends 31 Dec) is on these products". `endsOn` is the caller's shared, store-time-zone date; without it no end date is shown. */
export function conflictLine(i: ComposeConflictItem, endsOn?: (iso: string | null) => string | null): string {
  const scope = i.scope === "whole_order" ? "the whole order" : i.scope === "these_products" ? "these products" : "some of these products";
  const endDate = i.endsAt && endsOn ? endsOn(i.endsAt) : null;
  const ends = endDate ? `, ends ${endDate}` : "";
  const how = i.combines === true ? "adds to this offer" : i.combines === false ? "does not add to this offer: the better one applies" : "";
  return `${i.title} (${i.method === "code" ? "code" : "automatic"}${ends}) is on ${scope}${how ? ` and ${how}` : ""}.`;
}

/** The sentence for a refused call. The api's message is already the merchant's sentence; a few codes get a plainer lead. */
export function composeFailure(e: unknown): string {
  if (e instanceof ApiError) {
    // ★the charge could not be confirmed: said as it is, and never "nothing was charged" (it may have been). Trying again is free.
    if (e.code === "CHARGE_UNCONFIRMED") return e.message || "We couldn't confirm the charge. Check again in a moment.";
    if (e.status === 429 && e.code === "CREDITS_EXHAUSTED") return "You have no Peaks left for this. Top up and try again.";
    // the api says who may do it ("Only an owner or admin can approve an offer."); never one fixed sentence for every 403
    if (e.status === 403) return e.message || "You do not have permission to do that.";
    return e.message || "That did not work. Check Running in a moment before you try again.";
  }
  return "That did not work. Check Running in a moment before you try again.";
}

/** Offers Engine blockers read failed: the sentence, and whether trying again can help. */
export function blockersFailure(e: unknown): { sentence: string; retry: boolean } {
  if (e instanceof ApiError && e.code === "NOT_SUPPORTED") return { sentence: "Describing your own offer works for Shopify stores for now.", retry: false };
  return { sentence: "We could not check your store just now. Try again in a moment.", retry: true };
}

/** The price quote on a preview has lapsed (or the api says it is no longer honoured): the preview needs a fresh price, which costs no edit. */
export function quoteLapsed(price: ComposePrice, now: number): boolean {
  return typeof price.expiresAt === "number" && price.expiresAt <= now;
}
export function quoteNotHonoured(e: unknown): boolean {
  return e instanceof ApiError && e.code === "QUOTE_NOT_HONOURED";
}
/** What to say once a fresh price is shown after a quote was not honoured: "lapsed" only when the api says it expired, else the api's own reason. Nothing was charged either way (the quote is checked first). */
export function quoteNotHonouredSentence(e: unknown): string {
  const reason = e instanceof ApiError ? (e.details as { reason?: unknown } | undefined)?.reason : undefined;
  if (reason === "expired") return "The price you saw had lapsed, so nothing was charged. The price shown now is fresh. Approve again if you are happy with it.";
  const said = e instanceof ApiError && e.message ? e.message.trim() : "";
  return `${said ? `${said} ` : ""}Nothing was charged. The price shown now is fresh. Approve again if you are happy with it.`;
}

/** The preview and refine cards an approval answered with when the numbers or the clashes changed (409 PREVIEW_CHANGED / CONFLICT_CHANGED), else null. */
export function previewFromError(e: unknown): { preview: ComposePreview; refine: ComposeRefine } | null {
  if (!(e instanceof ApiError) || (e.code !== "PREVIEW_CHANGED" && e.code !== "CONFLICT_CHANGED")) return null;
  const d = e.details as { preview?: ComposePreview; refine?: ComposeRefine } | undefined;
  return d?.preview && d.refine ? { preview: d.preview, refine: d.refine } : null;
}

/** The over-budget figures of a refused approve (`error.details.budget`), else null. */
export function overBudgetFromError(e: unknown): OverBudget | null {
  if (!(e instanceof ApiError)) return null;
  const b = (e.details as { budget?: OverBudget } | undefined)?.budget;
  return b && typeof b.oneOrderMinor === "number" ? b : null;
}

/** The three kinds of warning (owner 2026-12-24). Nothing is worked out here: the kind is read off the api's own figures. */
export function warningKinds(w: MarginWarning): { loss: MarginWarningProduct[]; low: MarginWarningProduct[]; unknown: MarginWarningProduct[] } {
  const isLoss = (p: MarginWarningProduct) => p.marginPct !== null && typeof p.keepMinor === "number" && p.keepMinor < 0;
  return {
    loss: w.products.filter(isLoss),
    low: w.products.filter((p) => p.marginPct !== null && !isLoss(p)),
    unknown: w.products.filter((p) => p.marginPct === null),
  };
}

/** The words of the ONE tick: they cover every kind of warning shown. */
export function tickWords(w: MarginWarning): string {
  const k = warningKinds(w);
  const someCost = k.unknown.length === 0 && w.products.some((p) => p.costMissing);
  const parts: Array<[string, string]> = [];
  if (k.loss.length) parts.push(["Sell below cost anyway", "sell below cost"]);
  if (k.low.length) parts.push(["Run it at this margin", "run below my usual margin"]);
  if (k.unknown.length) parts.push([`Include ${k.unknown.length === 1 ? "it" : "them"} without knowing the profit`, "include products without knowing the profit"]);
  if (someCost) parts.push(["Go ahead with a cost missing", "go ahead with a cost missing"]);
  if (parts.length === 1) return parts[0]![0];
  return `Go ahead: ${parts.slice(0, -1).map((p) => p[1]).join(", ")} and ${parts[parts.length - 1]![1]}`;
}

/** A reply that was lost: no ApiError at all, a parse error, no status (0), a 408, or a server error other than the two 503s that say nothing was done. The press may have been saved, so its key is kept and its session is never abandoned. */
export function lostReply(e: unknown): boolean {
  if (!(e instanceof ApiError)) return true;
  // a server error may come after the row was written and the charge taken: only the two 503s that say nothing was done are definitive
  if (e.status >= 500 && e.code !== "TRY_AGAIN" && e.code !== "PRICE_UNAVAILABLE") return true;
  return e.code === "PARSE_ERROR" || e.status === 0 || e.status === 408;
}

/** A row exists for this approve answer's session (so a retry of it can never charge, and the session must not be abandoned). */
export function savedRow(r: ComposeApproved): boolean {
  return !!r.start?.recommendationId || r.alreadySaved === true || r.start?.status !== undefined || r.start?.approved === true || alreadyPaid(r);
}

/**
 * Is the session possibly saved after this failed press? Only a lost reply or APPROVAL_IN_PROGRESS (another press still starting it) SETS the mark.
 * Only a 429 and a 503 TRY_AGAIN can only KEEP a mark that is already there: a first press that is throttled, or refused with that 503, saved nothing. Any OTHER 5xx is a lost reply (`lostReply`) and sets the mark.
 * CREDITS_EXHAUSTED (no Peaks left) and PRICE_UNAVAILABLE are always definitive, so they clear it, as does any other 4xx.
 */
export function possiblySaved(e: unknown, already: boolean): boolean {
  if (lostReply(e) || !(e instanceof ApiError)) return true;
  if (e.code === "APPROVAL_IN_PROGRESS") return true;
  if (e.code === "CREDITS_EXHAUSTED" || e.code === "PRICE_UNAVAILABLE") return false;
  if (e.status === 429 || e.status >= 500) return already;
  return false;
}

/** The words the api's sentences must not carry to be shown as they are: places of the Shopify app that do not exist in the Console. */
const SHOPIFY_ONLY_PLACES = ["Promotions", "Waiting for your OK", "Growth page"];
/** An api sentence for the Console: itself when it names none of the Shopify app's places, else null (the card says it in its own words). */
export function consoleSentence(msg: string | null | undefined): string | null {
  if (typeof msg !== "string" || msg.trim() === "") return null;
  return SHOPIFY_ONLY_PLACES.some((w) => msg.includes(w)) ? null : msg;
}

/** The head of the toast for an offer that was approved but that Shopify could not set up (the card and the gone-card toast say it the same way). */
export const NOT_SET_UP_HEAD = "Approved, but Shopify could not set it up.";
