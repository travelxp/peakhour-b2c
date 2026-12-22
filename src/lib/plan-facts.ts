import type { PlanAudienceRead, PlanCoverAnswer, PlanCoverProduct, PlanReachRead, PlanShipBy, ProfitGuardAnswer } from "@/lib/api/campaign-plan";

/**
 * The words the plan page says about the plan's products and its limit per order (CAMPNEW). Pure: the api's figures in, one sentence out. Nothing here makes a figure up: a product with no
 * sales has no days of stock to say, a store that does not count a product's stock is said to be uncounted, and a limit with nothing under it is not worded at all.
 */

const MAX_NAMED = 3;

/** "A", "A and B", "A, B and C", "A, B, C and 2 more". */
export function listWords(names: readonly string[], max = MAX_NAMED): string {
  const shown = names.slice(0, max);
  const rest = names.length - shown.length;
  if (rest > 0) return `${shown.join(", ")} and ${rest} more`;
  if (shown.length <= 1) return shown[0] ?? "";
  return `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}`;
}

/** The names of the plan's products, or none when the plan has no products or they could not be read. */
export function productNames(cover: PlanCoverAnswer | undefined): string[] {
  return (cover?.products ?? []).map((p) => p.title).filter((t) => t.trim() !== "");
}

const daysWord = (n: number): string => (n < 1 ? "under a day" : `${Math.round(n)} ${Math.round(n) === 1 ? "day" : "days"}`);

/** The days after the first product, with the unit dropped ("26 of ...") but "under a day" kept whole. */
const laterDays = (n: number): string => (n < 1 ? "under a day" : String(Math.round(n)));

/** One product's stock in words. */
export function coverWords(p: PlanCoverProduct): string {
  if (!p.stockKnown) return `${p.title}: stock is not counted`;
  if (!p.inStock) return `${p.title}: out of stock`;
  if (p.daysOfCover === null) return `${p.title}: no recent sales to measure it by`;
  return `${daysWord(p.daysOfCover)} of ${p.title}`;
}

/**
 * "Today: 26 days of Corporate box, 41 of Festive hamper": the products whose cover is a number, the lowest first (so the ones that run out first are the ones named), then the ones with no number said apart.
 * Null when there is nothing to say (no products).
 */
export function coverLine(cover: PlanCoverAnswer | undefined): string | null {
  const products = cover?.products ?? [];
  if (products.length === 0 && (cover?.missing.length ?? 0) === 0) return null;
  // ★THE LOWEST ARE NAMED: sorted by days of cover, so a long list says the products that run out first, not the first three in the plan.
  const counted = products.filter((p) => p.stockKnown && p.inStock && p.daysOfCover !== null).sort((a, b) => a.daysOfCover! - b.daysOfCover!);
  const other = products.filter((p) => !counted.includes(p));
  const parts: string[] = [];
  if (counted.length > 0) {
    const shown = counted.slice(0, MAX_NAMED).map((p, i) => (i === 0 ? coverWords(p) : `${laterDays(p.daysOfCover!)} of ${p.title}`));
    const more = counted.length - shown.length;
    parts.push(`Today: ${shown.join(", ")}${more > 0 ? ` and ${more} more` : ""}`);
  }
  for (const p of other.slice(0, MAX_NAMED)) parts.push(coverWords(p));
  if (other.length > MAX_NAMED) parts.push(`${other.length - MAX_NAMED} more with no figure`);
  if ((cover?.missing.length ?? 0) > 0) parts.push(`${cover!.missing.length} chosen ${cover!.missing.length === 1 ? "product is" : "products are"} no longer in your catalog`);
  return `${parts.join(". ")}.`;
}

/** What the landing page's stock line says: true only when every product is counted and in stock; names the first one that is out of stock; null when nothing can be said. */
export function landingStock(cover: PlanCoverAnswer | undefined): { state: "ok" | "out" | "unknown"; text: string } | null {
  const products = cover?.products ?? [];
  // every chosen product gone from the catalog: nothing is counted, and the line says why
  const gone = cover?.missing.length ?? 0;
  // ★A PRODUCT GONE FROM THE CATALOG IS SAID WHATEVER ELSE REMAINS: the line never reads "In stock" (or names one out-of-stock product) while another chosen product no longer exists.
  if (gone > 0) return { state: "unknown", text: `${gone} chosen ${gone === 1 ? "product is" : "products are"} no longer in your catalog` };
  if (products.length === 0) return null;
  const out = products.find((p) => p.stockKnown && !p.inStock);
  if (out) return { state: "out", text: `${out.title} is out of stock` };
  if (products.every((p) => p.stockKnown) && (cover?.missing.length ?? 0) === 0) return { state: "ok", text: "In stock" };
  return { state: "unknown", text: "Stock is not counted for every product" };
}

/**
 * ★TROUBLE ON THE STOCK LINE: a counted product that is out of stock or whose cover is UNDER the days the guard pauses at (the plan's own number, else the api's threshold), or a chosen product gone from the catalog,
 * because the guard would pause this plan today. The same rule as the api's `atRisk`.
 */
export function stockTrouble(cover: PlanCoverAnswer | undefined, guardDays?: number, guardOn = true): boolean {
  // the guard-days line only counts when the guard is ON: with it off nothing pauses at any number of days
  const limit = guardOn ? (guardDays ?? cover?.thresholdDays) : undefined;
  // ★THE API'S OWN RULE (`atRisk` in plan-guards/stock.ts, which the guard pauses by): only a product whose stock IS counted can be at risk, and it is at risk when out of stock or its cover is UNDER the days. A product
  // whose stock is not counted is not trouble (the guard cannot act on it; the line already says "stock is not counted"). A chosen product gone from the catalog is still trouble.
  return (cover?.products ?? []).some((p) => p.stockKnown && (!p.inStock || (p.daysOfCover !== null && limit !== undefined && p.daysOfCover < limit))) || (cover?.missing.length ?? 0) > 0;
}

/** Whether the plan keeps taking orders past the ship-by day: worked out here from the plan's end day and the ship-by day, so a plan edited since the read is judged on its own dates. */
export function runsPastShipBy(shipBy: PlanShipBy | null | undefined, endDate: string): boolean {
  return !!shipBy && shipBy.shipBy !== null && endDate > shipBy.shipBy;
}

export interface LimitWords {
  /** "Aim for ₹450 an order." */
  aim: string | null;
  /** "The most you can pay is ₹612: that is what you keep on an average order of ₹2,180 after what the products cost. Above that, an order loses money." */
  most: string;
}

/**
 * The goal card's limit. The aim is the api's (75% of the limit, rounded down) and is said only when it came; the most is the limit itself. The average order and the cost are the same orders
 * the limit was worked from. The payment fee is named once, in `limitNotes`; delivery cost is never recorded, so it is never claimed. Null when there is no limit (the page then says why instead).
 */
export function limitWords(guard: ProfitGuardAnswer | undefined, money: (n: number) => string): LimitWords | null {
  if (!guard || guard.limitPerOrder == null) return null;
  const avg = guard.basis?.averageOrder;
  const keep = avg != null && avg > 0 ? ` on an average order of ${money(avg)}` : "";
  // ★THE PAYMENT FEE IS NAMED ONCE, under the goal card (`limitNotes`), not again in this sentence.
  return {
    aim: guard.aimPerOrder != null && guard.aimPerOrder > 0 ? `Aim for ${money(guard.aimPerOrder)} an order.` : null,
    most: `The most you can pay is ${money(guard.limitPerOrder)}: that is what you keep${keep} after what the products cost. Above that, an order loses money.`,
  };
}

/**
 * What the limit leaves out, said once under the goal card. The payment fee is read when the merchant has set it in Store details; delivery cost is not recorded on orders, so it is never claimed.
 */
export function limitNotes(guard: ProfitGuardAnswer | undefined): string {
  const fee = guard?.basis?.paymentFeePct;
  const paid = fee != null ? (fee > 0 ? `The ${fee}% payment fee is taken off.` : "Your payment fee is set to none.") : "Payment fees are not taken off: set your payment fee in Store details to include it.";
  return `${paid} Delivery cost is not recorded on your orders, so it is not taken off.`;
}

/** The cut-back rule, in the merchant's words. Said only for a plan whose result is an order. */
export const CUT_BACK_LINE = "If a channel's orders cost more than that, Peakhour cuts its daily budget back a step each week and tells you. You can undo it for 24 hours.";

const CHANNEL_NAME: Record<string, string> = { meta: "Instagram and Facebook", google: "Google", linkedin: "LinkedIn", x: "X", tiktok: "TikTok" };
export const channelName = (channel: string): string => CHANNEL_NAME[channel] ?? channel;

const dayWords = (ymd: string): string => {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!)).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
};

/**
 * The occasion line: "Christmas is on 25 December. Orders placed after 19 December may not arrive in time (dispatch 1 day, delivery up to 5)." and, only when the plan ends after that day, " Your plan runs to 26 December, past that day: end it sooner or say on the page that late orders miss Christmas." Without delivery days it says
 * which fact is missing instead of guessing a day. Null when the plan is near no occasion.
 */
export function shipByLine(shipBy: PlanShipBy | null | undefined, endDate: string): string | null {
  if (!shipBy) return null;
  const on = `${shipBy.occasion.name} is on ${dayWords(shipBy.occasion.date)}.`;
  if (shipBy.shipBy === null) return `${on} ${shipBy.missing ?? "Add your delivery days in Policies to see when orders must be in."}`;
  // ★A VALUE THE API DID NOT HAVE IS LEFT OUT, not shown as 0.
  const lead = [
    shipBy.dispatchDays != null ? `dispatch ${shipBy.dispatchDays} ${shipBy.dispatchDays === 1 ? "day" : "days"}` : null,
    shipBy.deliveryDays != null ? `delivery up to ${shipBy.deliveryDays} ${shipBy.deliveryDays === 1 ? "day" : "days"}` : null,
  ].filter((x): x is string => x !== null).join(", ");
  const inBrackets = lead ? ` (${lead})` : "";
  const tail = runsPastShipBy(shipBy, endDate) ? ` Your plan runs to ${dayWords(endDate)}, past that day: end it sooner or say on the page that late orders miss ${shipBy.occasion.name}.` : "";
  return `${on} Orders placed after ${dayWords(shipBy.shipBy)} may not arrive in time${inBrackets}.${tail}`;
}

/** One channel's audience size in words. A channel that publishes no count, or a set not counted yet, is "size known after start": never a zero. */
export function reachWords(reach: PlanReachRead): string {
  if (reach.kind === "count") return `about ${new Intl.NumberFormat("en").format(reach.value)} people`;
  if (reach.kind === "below_floor") return "too small for the channel to count";
  return "size known after start";
}

/** "Past buyers: Instagram and Facebook about 5,400 people; Google size known after start." One line per chosen audience; the channels the plan runs only. */
export function audienceLine(a: PlanAudienceRead): string {
  const parts = a.reads.map((r) => `${channelName(r.channel)} ${reachWords(r.reach)}`);
  return `${a.name}: ${parts.length > 0 ? parts.join("; ") : "size known after start"}.`;
}

/**
 * The recent-buyers switch's words under "Who sees it". Before Start: which of the plan's channels cannot take a customer list, so the page says so up front; it never claims a count (the list is made at Start).
 * `others` are the plan's channel names other than Meta (Instagram, Facebook and Meta's other apps), the only channel that takes a customer list today.
 */
export function recentBuyersNote(on: boolean, others: readonly string[], metaOn = true): string {
  if (!on) return "People who bought recently will see these ads too.";
  // with no Meta app on, nothing in the plan can take a customer list: say so up front instead of promising an exclusion
  if (!metaOn) return "Nobody is left out: none of this plan's channels can take a customer list yet.";
  const base = "At Start, people who bought in the last 30 days and agreed to marketing are left out. Their addresses are scrambled before they leave Peakhour.";
  return others.length === 0 ? base : `${base} ${listWords(others)} cannot take a customer list yet, so nobody is left out there.`;
}

/** The places each plan app shows in (the api's `sizes` table), so an ad is judged only against the apps that are on. A key no app names is kept. */
const APP_PLACEMENTS: Record<string, readonly string[]> = {
  instagram: ["instagram_", "audience_network"],
  facebook: ["facebook_", "audience_network"],
  messenger: [],
  threads: [],
  whatsapp_status: [],
  google_search: ["google_search"],
  google_shopping: ["google_pmax", "google_display", "google_discovery"],
  youtube: ["youtube_"],
  linkedin: ["linkedin_"],
  x: ["x_"],
  tiktok: ["tiktok_"],
};
const KNOWN_PLACEMENTS = Object.values(APP_PLACEMENTS).flat();
const placementHit = (key: string, prefix: string): boolean => (prefix.endsWith("_") ? key.startsWith(prefix) : key === prefix);
export function placementIsActive(key: string, appKeys: readonly string[]): boolean {
  if (!KNOWN_PLACEMENTS.some((p) => placementHit(key, p))) return true;
  return appKeys.some((a) => (APP_PLACEMENTS[a] ?? []).some((p) => placementHit(key, p)));
}
