import type { ActionCost } from "@/lib/action-cost";
import type { TileDelta } from "@/components/console/tile";
import type { ConsolePrice } from "@/components/console/price";
import type { CatalogItem } from "@/hooks/use-commerce-catalog";
import type { InventoryItem } from "@/hooks/use-inventory";
import type { ReviewListItem } from "@/hooks/use-commerce-reputation";
import type { Broadcast } from "@/lib/wa-marketing";
import type { PromoDraft } from "@/lib/api/commerce-console";
import { COMMERCE_WINDOW_DAYS } from "@/lib/commerce-window";
import { neutraliseFormula } from "@/lib/csv-cell";

/**
 * Pure helpers for the Commerce pages of the Console redesign: what a button says it costs, how a product's listing health and
 * a stock row are worded, and how the lists are filtered. Kept out of the components so each rule can be tested on its own.
 */

/** A rate-card answer as the number a Console button shows: a figure, 0 for free, `{ upTo }` when it varies, undefined while unknown. */
export function consolePriceOf(cost: ActionCost): ConsolePrice | undefined {
  if (cost.state === "free") return 0;
  if (cost.state === "priced") return cost.upTo ? { upTo: cost.peaks } : cost.peaks;
  return undefined;
}

export type ListingBand = "healthy" | "needs_work";

/**
 * ★A listing with anything left to fix needs work. The score is four yes/no checks (title, photo, description, price), so one missing part is exactly 75%, and the old "healthy from
 * 75%" cut called a product with no description at all Healthy while "Needs work" showed 0 (owner retest 2026-12-24, Kaya Studio Console Table).
 */
export function listingBand(health: { issues: readonly string[] }): ListingBand {
  return health.issues.length === 0 ? "healthy" : "needs_work";
}

export function listingPct(score: number): number {
  return Math.round(score * 100);
}

export type ProductFilter = "all" | "needs_work" | "healthy";

export function productCounts(items: readonly CatalogItem[]): Record<ProductFilter, number> {
  const needs = items.filter((i) => listingBand(i.health) === "needs_work").length;
  return { all: items.length, needs_work: needs, healthy: items.length - needs };
}

/** The products in a chip and a search box. The search matches the title, case-blind. */
export function filterProducts(items: readonly CatalogItem[], filter: ProductFilter, query: string): CatalogItem[] {
  const q = query.trim().toLowerCase();
  return items.filter((i) => {
    if (filter !== "all" && listingBand(i.health) !== filter) return false;
    return !q || (i.title ?? "").toLowerCase().includes(q);
  });
}

/** The rows of one page of a list. `page` is 1-based and clamped to the last page. */
export function pageOf<T>(rows: readonly T[], page: number, size: number): { rows: T[]; page: number; pages: number; from: number; to: number } {
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const p = Math.min(Math.max(1, page), pages);
  const start = (p - 1) * size;
  const slice = rows.slice(start, start + size);
  return { rows: slice, page: p, pages, from: rows.length ? start + 1 : 0, to: start + slice.length };
}

export type StockFilter = "at_risk" | "sold_out" | "too_much" | "all";

/** Days of stock under this count a product as at risk of selling out (the api's own cut is its `at_risk` band). */
export function stockFilterOf(item: InventoryItem): Exclude<StockFilter, "all">[] {
  const out: Exclude<StockFilter, "all">[] = [];
  if (item.health === "at_risk") out.push("at_risk");
  if (item.stockKnown !== false && item.stock === 0) out.push("sold_out");
  if (item.health === "slow") out.push("too_much");
  return out;
}

/** "More filters": how a product sells, whatever its band. */
export type StockExtra = "any" | "selling" | "not_selling" | "not_counted";
export const STOCK_EXTRAS: ReadonlyArray<{ key: StockExtra; label: string }> = [
  { key: "any", label: "Any" },
  { key: "selling", label: `Sold in the last ${COMMERCE_WINDOW_DAYS} days (paid orders)` },
  { key: "not_selling", label: `Not sold in the last ${COMMERCE_WINDOW_DAYS} days (paid orders only)` },
  { key: "not_counted", label: "Stock not counted" },
];
/** "Of 200 products, 1 sold in the last 30 days (paid orders only)": the context a "not sold" count needs, so 199 beside 3 paid orders does not read as an error. */
export function soldSummary(items: readonly InventoryItem[]): string {
  const sold = items.filter((i) => i.unitsSold > 0).length;
  return `Of ${items.length} ${items.length === 1 ? "product" : "products"}, ${sold} sold in the last ${COMMERCE_WINDOW_DAYS} days (paid orders only).`;
}
export function matchesStockExtra(item: InventoryItem, extra: StockExtra): boolean {
  if (extra === "selling") return item.unitsSold > 0;
  if (extra === "not_selling") return item.unitsSold === 0;
  if (extra === "not_counted") return item.stockKnown === false;
  return true;
}

export function stockCounts(items: readonly InventoryItem[]): Record<StockFilter, number> {
  const c: Record<StockFilter, number> = { at_risk: 0, sold_out: 0, too_much: 0, all: items.length };
  for (const i of items) for (const f of stockFilterOf(i)) c[f] += 1;
  return c;
}

export function filterStock(items: readonly InventoryItem[], filter: StockFilter, query: string): InventoryItem[] {
  const q = query.trim().toLowerCase();
  return items.filter((i) => (filter === "all" || stockFilterOf(i).includes(filter)) && (!q || (i.title ?? "").toLowerCase().includes(q)));
}

/** "4 days", "Out of stock" or "" when the cover is not known. */
export function coverWords(daysOfCover: number | null, stock: number | null): string {
  if (stock === 0) return "Out of stock";
  if (daysOfCover === null) return "";
  return daysOfCover === 1 ? "1 day" : `${daysOfCover} days`;
}

/** Units sold per day over the window, one decimal: "9.5". */
export function perDay(unitsSold: number, windowDays: number): string {
  if (windowDays <= 0) return "0";
  return (Math.round((unitsSold / windowDays) * 10) / 10).toFixed(1);
}

export type ReviewFilter = "needs_reply" | "replied" | "low" | "all";

export function reviewFilterOf(r: ReviewListItem): Exclude<ReviewFilter, "all">[] {
  const out: Exclude<ReviewFilter, "all">[] = [];
  if (r.responseStatus !== "published") out.push("needs_reply");
  else out.push("replied");
  if (r.rating !== null && r.rating <= 2) out.push("low");
  return out;
}

export function reviewCounts(items: readonly ReviewListItem[]): Record<ReviewFilter, number> {
  const c: Record<ReviewFilter, number> = { needs_reply: 0, replied: 0, low: 0, all: items.length };
  for (const r of items) for (const f of reviewFilterOf(r)) c[f] += 1;
  return c;
}

export function filterReviews(items: readonly ReviewListItem[], filter: ReviewFilter, query: string): ReviewListItem[] {
  const q = query.trim().toLowerCase();
  return items.filter((r) => {
    if (filter !== "all" && !reviewFilterOf(r).includes(filter)) return false;
    return !q || `${r.authorName ?? ""} ${r.title ?? ""} ${r.bodySnippet ?? ""}`.toLowerCase().includes(q);
  });
}

/** Five stars as words beside the glyphs: "2 of 5 stars". */
export function starsWords(rating: number | null): string {
  return rating === null ? "No rating" : `${rating} of 5 stars`;
}

export function initialsOf(name: string | null): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return (parts[0]![0]! + (parts.length > 1 ? parts[parts.length - 1]![0]! : "")).toUpperCase();
}

export type PromoFilter = "all" | "drafts" | "scheduled" | "sent";

/** One row of the Promo messages list: a saved draft or a promo that was set up (scheduled, sending, sent or cancelled). `key` is the address value `?item=` holds. */
export type PromoItem = { kind: "draft"; key: string; draft: PromoDraft } | { kind: "promo"; key: string; b: Broadcast };

export const promoKey = (kind: PromoItem["kind"], id: string): string => `${kind}:${id}`;

/** Drafts first (newest save first), then the promos as the api listed them (newest first). */
export function promoItems(drafts: readonly PromoDraft[] | undefined, rows: readonly Broadcast[] | undefined): PromoItem[] {
  const d = [...(drafts ?? [])].sort((x, y) => y.updatedAt.localeCompare(x.updatedAt)).map((draft): PromoItem => ({ kind: "draft", key: promoKey("draft", draft.id), draft }));
  return [...d, ...(rows ?? []).map((b): PromoItem => ({ kind: "promo", key: promoKey("promo", b.id), b }))];
}

/** The sent promos are everything that is neither a draft nor waiting to go out: sending, sent and cancelled stay under Sent. */
export function promoFilterOf(item: PromoItem): Exclude<PromoFilter, "all"> {
  if (item.kind === "draft") return "drafts";
  return item.b.status === "scheduled" ? "scheduled" : "sent";
}

export function promoCounts(items: readonly PromoItem[]): Record<PromoFilter, number> {
  const c: Record<PromoFilter, number> = { all: items.length, drafts: 0, scheduled: 0, sent: 0 };
  for (const it of items) c[promoFilterOf(it)] += 1;
  return c;
}

const nameOf = (it: PromoItem) => (it.kind === "draft" ? it.draft.name : it.b.name);
const audienceOf = (it: PromoItem) => (it.kind === "draft" ? it.draft.audience.kind : it.b.audience.kind);

/** The chip, the search (by name) and the "More filters" group (an audience kind, or "" for any). */
export function filterPromos(items: readonly PromoItem[], filter: PromoFilter, query: string, audience = ""): PromoItem[] {
  const q = query.trim().toLowerCase();
  return items.filter((it) => (filter === "all" || promoFilterOf(it) === filter) && (!audience || audienceOf(it) === audience) && (!q || nameOf(it).toLowerCase().includes(q)));
}

/** A sent promo belongs in the results table while it falls inside the Commerce window (the last 30 days by default). A promo with no start time is not "sent" yet. */
export function sentInWindow(b: Pick<Broadcast, "status" | "startedAt">, now: Date, days = COMMERCE_WINDOW_DAYS): boolean {
  if (b.status !== "sending" && b.status !== "sent") return false;
  const at = b.startedAt ? new Date(b.startedAt).getTime() : NaN;
  return Number.isFinite(at) && at >= now.getTime() - days * 86_400_000;
}

/** A rate of the messages sent as a whole percent ("97%"); "?" when nothing was sent, never 0%. */
export function rateOf(part: number, sent: number): string {
  return sent > 0 ? `${Math.round((part / sent) * 100)}%` : "?";
}

/**
 * Each "not yet" answer of the search-visibility read names its own fix (the api shaped it that way); none points at a control that does not exist.
 * An arm this page does not know is not `pending`: it says so rather than telling the merchant to wait.
 */
export function visibilityNotReady(arm: string | undefined): string {
  if (arm === "not_connected") return "Connect Google Search Console in Connected accounts to see how your products appear in Google.";
  if (arm === "not_configured") return "No Search Console site is set for this business yet. Pick the site this store sells from in Connected accounts.";
  if (arm === "pending") return "We read Google Search Console about once a day. This fills in after the first pass finds your store.";
  return "We can't show this yet. Refresh in a few minutes, and contact support if it persists.";
}

/** The tone of a search-visibility verdict as a Console status pill tone; the word always comes with it. */
export function visibilityTone(tone: "success" | "warning" | "neutral" | "critical"): "ok" | "high" | "med" | "crit" {
  return tone === "success" ? "ok" : tone === "warning" ? "high" : tone === "critical" ? "crit" : "med";
}

/** The CSV of the products on screen (a download, so every cell is quoted). */
export function productsCsv(rows: readonly CatalogItem[], money: (minor: number | null, currency: string | null) => string): string {
  // A product's title and issues are shop text: guarded against spreadsheet formulas (2026-12-31).
  const cell = (v: string) => `"${neutraliseFormula(v).replace(/"/g, '""')}"`;
  const head = ["Product", "Listing health", "Issues", "Price", "Status"].map(cell).join(",");
  const body = rows.map((r) => [r.title || "Untitled product", `${listingPct(r.health.qualityScore)}%`, r.health.issues.join("; "), money(r.priceMinor, r.currency), r.status].map(cell).join(","));
  return [head, ...body].join("\n");
}

/** One read the Needs you header depends on. `atLeast` marks a count the api could not give in full (shown as "N+"). */
export type NeedsRead = { state: "pending" } | { state: "error" } | { state: "ok"; count: number; atLeast?: boolean };

/** The recommendations read: the api's counts of the WHOLE list by kind when it sends them, else only the total (an older api). */
export type NeedsRecs =
  | { state: "pending" }
  | { state: "error" }
  | { state: "ok"; total: number; kinds?: { price: number; offer: number; other: number } };

/**
 * The Needs you header on Commerce, by kind ("2 price tests · 3 stock or listing jobs · 1 offer idea · 4 reviews"), from the api's COUNTS of the whole list
 * (`totalsByKind`, each recommendation in one bucket), never from the one page of items shown. With an older api that sends only the total it says "N to decide".
 * States are never flattened: while recommendations or reviews are pending it is "…"; a failed recommendations read is "?" (a worked read is never "?");
 * a failed reviews read says "couldn't read reviews" (the caller offers a retry) instead of dropping them or saying "Nothing waiting"; a failed offers read adds
 * "couldn't read offers" (the Offers row below is missing then; the offer count itself comes from the recommendations read).
 */
export function needsYouHeader(recs: NeedsRecs, reviews: NeedsRead, offers: NeedsRead, cod: NeedsRead & { blocked?: boolean } = { state: "ok", count: 0 }): { text: string; reviewsFailed: boolean; offersFailed: boolean; codFailed: boolean } {
  const codFailed = cod.state === "error";
  const reviewsFailed = reviews.state === "error";
  const offersFailed = offers.state === "error";
  if (recs.state === "error") return { text: "?", reviewsFailed, offersFailed, codFailed };
  if (recs.state === "pending" || reviews.state === "pending" || cod.state === "pending") return { text: "…", reviewsFailed: false, offersFailed: false, codFailed: false };
  const part = (n: number, one: string, many: string) => (n > 0 ? `${n} ${n === 1 ? one : many}` : null);
  const kinds = recs.kinds;
  const parts: Array<string | null> = [
    ...(kinds
      ? [part(kinds.price, "price test", "price tests"), part(kinds.other, "stock or listing job", "stock or listing jobs"), part(kinds.offer, "offer idea", "offer ideas")]
      : [part(recs.total, "to decide", "to decide")]),
    cod.state === "ok" ? (cod.count > 0 ? `${cod.count}${cod.atLeast ? "+" : ""} COD ${cod.count === 1 && !cod.atLeast ? "order" : "orders"}` : null) : null,
    reviews.state === "ok" ? (reviews.count > 0 ? `${reviews.count}${reviews.atLeast ? "+" : ""} ${reviews.count === 1 && !reviews.atLeast ? "review" : "reviews"}` : null) : "couldn't read reviews",
    offersFailed ? "couldn't read offers" : null,
    codFailed ? "couldn't read COD orders" : null,
    cod.blocked ? "can't check held COD orders" : null,
  ];
  const text = parts.filter((x): x is string => x !== null).join(" · ");
  return { text: text || "Nothing waiting", reviewsFailed, offersFailed, codFailed };
}

/**
 * The cash-on-delivery row of Needs you: how many orders are on hold and how long the oldest has been waiting since it was PLACED (the api sends no time the hold began, so
 * the words say "placed", never "held"). `null` is no row: nothing is on hold. `atLeast` is the api's flag that more are held than it listed ("3+"). An order with no usable time
 * counts and never sets "oldest"; a time a little ahead of the clock (skew) reads as 0 hours, not as missing.
 */
export function codOnHoldRow(rows: ReadonlyArray<{ placedAt: string | null }>, atLeast: boolean, now: number): { count: number; atLeast: boolean; oldest: string | null } | null {
  if (rows.length === 0) return null;
  const times = rows.map((r) => (r.placedAt ? Date.parse(r.placedAt) : Number.NaN)).filter((t) => !Number.isNaN(t));
  let oldest: string | null = null;
  if (times.length > 0) {
    const hours = Math.max(0, Math.floor((now - Math.min(...times)) / 3_600_000));
    oldest = hours < 1 ? "placed less than an hour ago" : hours < 48 ? `placed ${hours} ${hours === 1 ? "hour" : "hours"} ago` : `placed ${Math.floor(hours / 24)} days ago`;
  }
  return { count: rows.length, atLeast, oldest };
}

/** The "was" price shown beside a price: only a compare-at that is really above the price (the api checks this too; an older or odd value never shows). */
export function wasPriceLabel(item: { priceMinor: number | null; compareAtMinor?: number | null; currency: string | null }, money: (minor: number | null, currency: string | null) => string): string | null {
  const was = item.compareAtMinor;
  if (typeof was !== "number" || item.priceMinor === null || was <= item.priceMinor) return null;
  return money(was, item.currency);
}

/** "138 in stock · 4 sold out" for the Stores card's Products tile, from the api's split. Null when the api sent none (an older api): the tile keeps its plain source line, never a guessed split. */
/**
 * Whether the Products tile may say "Synced". The sync read is the ACTIVE store's, so another store's card never borrows it (owner review 2026-12-23): it needs a check that has run, no failure
 * since, and the card to be the active store.
 */
export function showSyncedPill(sync: { syncedAt?: string | null; failedAt?: string | null } | undefined, cardMerchantId: string | undefined, activeMerchantId: string | undefined): boolean {
  if (!sync?.syncedAt || !cardMerchantId || cardMerchantId !== activeMerchantId) return false;
  return !(sync.failedAt && new Date(sync.failedAt) > new Date(sync.syncedAt));
}

export function stockSplitLine(inv: { inStock?: number; soldOut?: number } | undefined, formatNumber: (n: number) => string): string | null {
  if (!inv || typeof inv.inStock !== "number" || typeof inv.soldOut !== "number") return null;
  return `${formatNumber(inv.inStock)} in stock · ${formatNumber(inv.soldOut)} sold out`;
}

/**
 * The "Products at risk of selling out" change line: "▲ 4 more than 30 days ago". Fewer is good (▼, green), more is bad (▲, red).
 * ★No prior (the api could not tell it, or an older api sent none) is NO line, never "no change" and never a count from zero.
 */
export function atRiskDelta(now: number, prior: { count: number; windowDays: number } | null | undefined): TileDelta | undefined {
  if (!prior || !Number.isFinite(prior.count) || !Number.isFinite(now)) return undefined;
  const diff = now - prior.count;
  const vs = `than ${prior.windowDays} days ago`;
  if (diff === 0) return { value: "no change", tone: "flat", vs: `from ${prior.windowDays} days ago` };
  return diff > 0 ? { value: `${diff} more`, tone: "bad", arrow: "▲", vs } : { value: `${-diff} fewer`, tone: "good", arrow: "▼", vs };
}

/** "all since 20 Nov": a rising theme whose every mention is recent, with the first one's day in the business's time zone. Null when it is not that. */
export function themeSinceLine(t: { trend: string | null; count: number; recentCount: number; firstMentionAt: string | null }, zone: string): string | null {
  if (t.trend !== "rising" || t.recentCount !== t.count || !t.firstMentionAt) return null;
  const d = new Date(t.firstMentionAt);
  if (Number.isNaN(d.getTime())) return null;
  return `all since ${new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: zone }).format(d)}`;
}
