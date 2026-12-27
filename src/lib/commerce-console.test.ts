import { describe, expect, it } from "vitest";
import {
  consolePriceOf,
  needsYouHeader,
  codOnHoldRow,
  wasPriceLabel,
  showSyncedPill, stockSplitLine,
  coverWords,
  filterProducts,
  filterPromos,
  filterReviews,
  filterStock,
  initialsOf,
  listingBand,
  pageOf,
  perDay,
  productCounts,
  productsCsv,
  promoCounts,
  promoItems,
  promoKey,
  sentInWindow,
  rateOf,
  reviewCounts,
  starsWords,
  stockCounts,
  visibilityNotReady,
  visibilityTone,
} from "@/lib/commerce-console";
import { priceLabel } from "@/components/console/price";
import type { CatalogItem } from "@/hooks/use-commerce-catalog";
import type { InventoryItem } from "@/hooks/use-inventory";
import type { ReviewListItem } from "@/hooks/use-commerce-reputation";
import type { Broadcast } from "@/lib/wa-marketing";

const product = (title: string, score: number, issues: string[] = []): CatalogItem => ({ productId: title, title, imageUrl: null, priceMinor: 42000, currency: "INR", status: "active", channel: "shopify", health: { qualityScore: score, issues }, sourceProductId: title, category: null, vendor: null, stock: null, unitsSold: null });
const stock = (title: string, over: Partial<InventoryItem> = {}): InventoryItem => ({ sourceProductId: title, title, stock: 10, unitsSold: 28, daysOfCover: 10, health: "healthy", ...over });
const review = (id: string, over: Partial<ReviewListItem> = {}): ReviewListItem => ({ id, title: null, bodySnippet: "Lovely", rating: 5, authorName: "Priya Varghese", sentiment: "positive", themes: [], reviewedAt: null, responseStatus: null, responseDraft: null, ...over });
const promo = (id: string, status: Broadcast["status"], name = id): Broadcast => ({ id, name, templateName: "t", message: "m", audience: { kind: "all_opted_in" }, audienceSize: 10, estimate: null, status, scheduledFor: "2026-11-05T10:00:00.000Z", startedAt: null, finishedAt: null, counts: { queued: 0, sent: 0, delivered: 0, read: 0, replied: 0, failed: 0, skipped: 0, attributedOrders: 0, attributedMinor: 0 }, canCancel: false });

describe("price on the button (rule E3)", () => {
  it("reads a figure, free and up-to off the rate-card answer, and shows nothing while unknown", () => {
    expect(consolePriceOf({ state: "priced", peaks: 12, upTo: false })).toBe(12);
    expect(consolePriceOf({ state: "priced", peaks: 240, upTo: true })).toEqual({ upTo: 240 });
    expect(consolePriceOf({ state: "free" })).toBe(0);
    expect(consolePriceOf({ state: "loading" })).toBeUndefined();
    expect(consolePriceOf({ state: "unknown" })).toBeUndefined();
  });

  it("says it as the Console words it", () => {
    expect(priceLabel(consolePriceOf({ state: "priced", peaks: 12, upTo: false }))).toBe("· 12 Peaks");
    expect(priceLabel(consolePriceOf({ state: "free" }))).toBe("· free");
    expect(priceLabel(consolePriceOf({ state: "unknown" }))).toBe("");
  });
});

describe("products", () => {
  const items = [product("Black pepper", 0.88), product("Hamper", 0.54, ["thin_description"]), product("Turmeric", 0.84)];
  it("★one issue is enough to need work: a product with no description scores exactly 75% and was called Healthy", () => {
    expect(listingBand({ issues: ["thin_description"] })).toBe("needs_work");
    expect(listingBand({ issues: [] })).toBe("healthy");
    const kaya = [product("Kaya Studio Console Table", 0.75, ["thin_description"])];
    expect(productCounts(kaya)).toEqual({ all: 1, needs_work: 1, healthy: 0 });
    expect(filterProducts(kaya, "healthy", "")).toEqual([]);
  });
  it("counts the chips so they add up", () => {
    expect(productCounts(items)).toEqual({ all: 3, needs_work: 1, healthy: 2 });
  });
  it("filters by chip and by a case-blind search", () => {
    expect(filterProducts(items, "needs_work", "").map((i) => i.title)).toEqual(["Hamper"]);
    expect(filterProducts(items, "all", "  TURM ").map((i) => i.title)).toEqual(["Turmeric"]);
    expect(filterProducts(items, "healthy", "hamper")).toEqual([]);
  });
  it("pages and clamps", () => {
    const rows = Array.from({ length: 52 }, (_, i) => i);
    expect(pageOf(rows, 1, 25)).toMatchObject({ page: 1, pages: 3, from: 1, to: 25 });
    expect(pageOf(rows, 9, 25)).toMatchObject({ page: 3, from: 51, to: 52 });
    expect(pageOf([], 1, 25)).toMatchObject({ pages: 1, from: 0, to: 0 });
  });
  it("quotes every CSV cell", () => {
    const csv = productsCsv([product('Pepper "250" g', 0.9)], (m) => String(m));
    expect(csv.split("\n")[1]).toBe('"Pepper ""250"" g","90%","","42000","active"');
  });
  it("names each search-visibility 'not yet' arm's own fix, and an unknown arm is not 'pending'", () => {
    expect(visibilityNotReady("not_connected")).toContain("Connect Google Search Console");
    expect(visibilityNotReady("not_configured")).toContain("No Search Console site");
    expect(visibilityNotReady("pending")).toContain("once a day");
    expect(visibilityNotReady("mystery")).not.toContain("once a day");
  });
  it("maps verdict tones to pills with the word kept elsewhere", () => {
    expect(visibilityTone("success")).toBe("ok");
    expect(visibilityTone("critical")).toBe("crit");
    expect(visibilityTone("warning")).toBe("high");
    expect(visibilityTone("neutral")).toBe("med");
  });
});

describe("stock", () => {
  const items = [
    stock("Hamper", { health: "at_risk", stock: 38, daysOfCover: 4 }),
    stock("Cardamom", { health: "at_risk", stock: 0, daysOfCover: null }),
    stock("Sambar", { health: "slow", stock: 180, daysOfCover: 60 }),
    stock("Loose tea", { health: "healthy", stock: null, stockKnown: false, daysOfCover: null }),
  ];
  it("counts at risk, sold out and too much stock; a product whose stock is not counted is never sold out", () => {
    expect(stockCounts(items)).toEqual({ at_risk: 2, sold_out: 1, too_much: 1, all: 4 });
  });
  it("filters and searches", () => {
    expect(filterStock(items, "sold_out", "").map((i) => i.title)).toEqual(["Cardamom"]);
    expect(filterStock(items, "all", "sam").map((i) => i.title)).toEqual(["Sambar"]);
  });
  it("words the cover and the pace", () => {
    expect(coverWords(4, 38)).toBe("4 days");
    expect(coverWords(1, 3)).toBe("1 day");
    expect(coverWords(null, 0)).toBe("Out of stock");
    expect(coverWords(null, 12)).toBe("");
    expect(perDay(266, 28)).toBe("9.5");
    expect(perDay(5, 0)).toBe("0");
  });
});

describe("reviews", () => {
  const items = [review("a", { rating: 2 }), review("b", { rating: 5, responseStatus: "published" }), review("c", { rating: 1, responseStatus: "drafted" })];
  it("counts the queue chips", () => {
    expect(reviewCounts(items)).toEqual({ needs_reply: 2, replied: 1, low: 2, all: 3 });
  });
  it("filters by chip and search", () => {
    expect(filterReviews(items, "low", "").map((r) => r.id)).toEqual(["a", "c"]);
    expect(filterReviews(items, "replied", "").map((r) => r.id)).toEqual(["b"]);
    expect(filterReviews(items, "all", "priya")).toHaveLength(3);
  });
  it("puts words beside the stars", () => {
    expect(starsWords(2)).toBe("2 of 5 stars");
    expect(starsWords(null)).toBe("No rating");
    expect(initialsOf("Priya Varghese")).toBe("PV");
    expect(initialsOf(null)).toBe("?");
  });
});

describe("promos", () => {
  const draft = (id: string, updatedAt: string, kind = "all_opted_in") => ({ id, name: `Draft ${id}`, templateName: "t", language: "en", bodyParams: [], audience: { kind }, scheduledFor: null, createdAt: updatedAt, updatedAt });
  const rows = [promo("d", "scheduled"), promo("s", "sent"), promo("x", "sending"), promo("c", "cancelled")];
  const items = promoItems([draft("old", "2026-12-01T00:00:00Z"), draft("new", "2026-12-05T00:00:00Z", "cod_buyers")], rows);
  it("lists drafts first, newest save first, then the promos", () => {
    expect(items.map((i) => i.key)).toEqual(["draft:new", "draft:old", "promo:d", "promo:s", "promo:x", "promo:c"]);
    expect(promoKey("promo", "s")).toBe("promo:s");
  });
  it("counts All, Drafts, Scheduled and Sent; sending and cancelled stay under Sent", () => {
    expect(promoCounts(items)).toEqual({ all: 6, drafts: 2, scheduled: 1, sent: 3 });
    expect(filterPromos(items, "scheduled", "").map((i) => i.key)).toEqual(["promo:d"]);
    expect(filterPromos(items, "drafts", "").map((i) => i.key)).toEqual(["draft:new", "draft:old"]);
  });
  it("searches by name and narrows by audience in More filters", () => {
    expect(filterPromos(items, "all", "draft o").map((i) => i.key)).toEqual(["draft:old"]);
    expect(filterPromos(items, "all", "", "cod_buyers").map((i) => i.key)).toEqual(["draft:new"]);
    expect(filterPromos(items, "sent", "", "cod_buyers")).toEqual([]);
  });
  it("puts a promo in the results table only while it falls inside the last 30 days", () => {
    const now = new Date("2026-12-21T00:00:00Z");
    expect(sentInWindow({ status: "sent", startedAt: "2026-12-01T00:00:00Z" }, now)).toBe(true);
    expect(sentInWindow({ status: "sending", startedAt: "2026-11-22T00:00:00Z" }, now)).toBe(true);
    expect(sentInWindow({ status: "sent", startedAt: "2026-11-20T00:00:00Z" }, now)).toBe(false);
    expect(sentInWindow({ status: "scheduled", startedAt: null }, now)).toBe(false);
    expect(sentInWindow({ status: "cancelled", startedAt: "2026-12-10T00:00:00Z" }, now)).toBe(false);
    expect(sentInWindow({ status: "sent", startedAt: null }, now)).toBe(false);
  });
  it("never prints 0% for nothing sent", () => {
    expect(rateOf(0, 0)).toBe("?");
    expect(rateOf(97, 100)).toBe("97%");
  });
});

describe("the Commerce Needs you header", () => {
  const ok = (count: number, atLeast?: boolean) => ({ state: "ok" as const, count, ...(atLeast ? { atLeast } : {}) });
  const recs = { state: "ok" as const, total: 9, kinds: { price: 2, offer: 1, other: 6 } };
  it("counts by kind from the server totals, leaves out a kind with none, and says so when nothing waits", () => {
    expect(needsYouHeader(recs, ok(4), ok(1)).text).toBe("2 price tests · 6 stock or listing jobs · 1 offer idea · 4 reviews");
    expect(needsYouHeader({ state: "ok", total: 1, kinds: { price: 0, offer: 0, other: 1 } }, ok(1), ok(0)).text).toBe("1 stock or listing job · 1 review");
    expect(needsYouHeader({ state: "ok", total: 0, kinds: { price: 0, offer: 0, other: 0 } }, ok(0), ok(0)).text).toBe("Nothing waiting");
  });
  it("an api that sends only the total reads \"N to decide\", never a question mark for a read that worked", () => {
    expect(needsYouHeader({ state: "ok", total: 5 }, ok(2), ok(0)).text).toBe("5 to decide · 2 reviews");
  });
  it("a capped review count reads N+", () => {
    expect(needsYouHeader(recs, ok(20, true), ok(0)).text).toContain("20+ reviews");
  });
  it("is an ellipsis while recommendations or reviews are pending, and a question mark only when recommendations failed", () => {
    expect(needsYouHeader({ state: "pending" }, ok(1), ok(1)).text).toBe("…");
    expect(needsYouHeader(recs, { state: "pending" }, ok(1)).text).toBe("…");
    expect(needsYouHeader({ state: "error" }, ok(1), ok(1)).text).toBe("?");
  });
  it("a failed reviews read says so and flags a retry; it is never dropped or read as nothing", () => {
    const h = needsYouHeader({ state: "ok", total: 0, kinds: { price: 0, offer: 0, other: 0 } }, { state: "error" }, ok(0));
    expect(h).toEqual({ text: "couldn't read reviews", reviewsFailed: true, offersFailed: false, codFailed: false });
  });
  it("a failed offers read says so and flags a retry; the offer count still comes from the recommendations", () => {
    const h = needsYouHeader(recs, ok(0), { state: "error" });
    expect(h.text).toBe("2 price tests · 6 stock or listing jobs · 1 offer idea · couldn't read offers");
    expect(h.offersFailed).toBe(true);
  });
});

describe("cash-on-delivery on hold in Needs you", () => {
  const NOW = Date.parse("2026-12-23T12:00:00Z");
  const at = (hoursAgo: number) => ({ placedAt: new Date(NOW - hoursAgo * 3_600_000).toISOString() });
  it("is no row when nothing is on hold", () => {
    expect(codOnHoldRow([], false, NOW)).toBeNull();
  });
  it("counts the orders and says how long the oldest has waited, in hours then days", () => {
    expect(codOnHoldRow([at(1), at(5), at(2)], false, NOW)).toEqual({ count: 3, atLeast: false, oldest: "placed 5 hours ago" });
    expect(codOnHoldRow([at(1.2)], false, NOW)).toEqual({ count: 1, atLeast: false, oldest: "placed 1 hour ago" });
    expect(codOnHoldRow([at(72)], false, NOW)?.oldest).toBe("placed 3 days ago");
  });
  it("a time a little ahead of the clock reads as 0 hours, not as missing", () => {
    expect(codOnHoldRow([{ placedAt: new Date(NOW + 60_000).toISOString() }], false, NOW)?.oldest).toBe("placed less than an hour ago");
    expect(codOnHoldRow([at(0.2)], false, NOW)?.oldest).toBe("placed less than an hour ago");
  });
  it("an order with no usable time counts but never sets 'oldest'; the api's more-than-listed flag is kept", () => {
    expect(codOnHoldRow([{ placedAt: null }, { placedAt: "garbage" }], true, NOW)).toEqual({ count: 2, atLeast: true, oldest: null });
  });
  it("the header counts COD orders; a failed COD read says so and is never a zero", () => {
    const ok = (n: number) => ({ state: "ok" as const, count: n });
    const recs = { state: "ok" as const, total: 0, kinds: { price: 0, offer: 0, other: 0 } };
    expect(needsYouHeader(recs, ok(4), ok(0), ok(3)).text).toBe("3 COD orders · 4 reviews");
    const failed = needsYouHeader(recs, ok(4), ok(0), { state: "error" });
    expect(failed.text).toBe("4 reviews · couldn't read COD orders");
    expect(failed.codFailed).toBe(true);
    // more held than listed: "3+", never a flat 3
    expect(needsYouHeader(recs, ok(0), ok(0), { state: "ok", count: 3, atLeast: true }).text).toBe("3+ COD orders");
    // a COD read still pending is pending ("…"), never "Nothing waiting"
    expect(needsYouHeader(recs, ok(0), ok(0), { state: "pending" }).text).toBe("…");
  });
});

describe("wasPriceLabel", () => {
  const money = (m: number | null) => `₹${m}`;
  it("shows a compare-at only when it is above the price", () => {
    expect(wasPriceLabel({ priceMinor: 16200, compareAtMinor: 19000, currency: "INR" }, money)).toBe("₹19000");
    expect(wasPriceLabel({ priceMinor: 16200, compareAtMinor: 16200, currency: "INR" }, money)).toBeNull();
    expect(wasPriceLabel({ priceMinor: 16200, compareAtMinor: null, currency: "INR" }, money)).toBeNull();
    expect(wasPriceLabel({ priceMinor: 16200, currency: "INR" }, money)).toBeNull();
    expect(wasPriceLabel({ priceMinor: null, compareAtMinor: 100, currency: "INR" }, money)).toBeNull();
  });
});

describe("stockSplitLine", () => {
  const n = (x: number) => String(x);
  it("says in stock and sold out from the api's split, and nothing when the api sent none (never a guessed split or a 0)", () => {
    expect(stockSplitLine({ inStock: 138, soldOut: 4 }, n)).toBe("138 in stock · 4 sold out");
    expect(stockSplitLine({ inStock: 10, soldOut: 0 }, n)).toBe("10 in stock · 0 sold out");
    expect(stockSplitLine({ inStock: 10 }, n)).toBeNull();
    expect(stockSplitLine(undefined, n)).toBeNull();
  });
});

describe("showSyncedPill", () => {
  const ok = { syncedAt: "2026-12-22T10:00:00Z" };
  it("shows for the active store after a clean check", () => {
    expect(showSyncedPill(ok, "m1", "m1")).toBe(true);
  });
  it("another store's card never borrows the active store's sync", () => {
    expect(showSyncedPill(ok, "m2", "m1")).toBe(false);
    expect(showSyncedPill(ok, "m1", undefined)).toBe(false);
  });
  it("hides when no check has run or the last check failed", () => {
    expect(showSyncedPill({}, "m1", "m1")).toBe(false);
    expect(showSyncedPill(undefined, "m1", "m1")).toBe(false);
    expect(showSyncedPill({ ...ok, failedAt: "2026-12-22T11:00:00Z" }, "m1", "m1")).toBe(false);
    expect(showSyncedPill({ ...ok, failedAt: "2026-12-22T09:00:00Z" }, "m1", "m1")).toBe(true);
  });
});

describe("atRiskDelta and themeSinceLine (GAPS-4)", () => {
  it("more at risk is bad (▲), fewer is good (▼), equal is flat", async () => {
    const { atRiskDelta } = await import("./commerce-console");
    const p = { count: 3, windowDays: 30 };
    expect(atRiskDelta(7, p)).toEqual({ value: "4 more", tone: "bad", arrow: "▲", vs: "than 30 days ago" });
    expect(atRiskDelta(2, p)).toEqual({ value: "1 fewer", tone: "good", arrow: "▼", vs: "than 30 days ago" });
    expect(atRiskDelta(3, p)).toEqual({ value: "no change", tone: "flat", vs: "from 30 days ago" });
  });
  it("no prior is no line, never zero", async () => {
    const { atRiskDelta } = await import("./commerce-console");
    expect(atRiskDelta(7, null)).toBeUndefined();
    expect(atRiskDelta(7, undefined)).toBeUndefined();
  });
  it("'all since 20 Nov' only for a rising theme whose every mention is recent, on the business's own day", async () => {
    const { themeSinceLine } = await import("./commerce-console");
    const t = { trend: "rising", count: 6, recentCount: 6, firstMentionAt: "2026-11-19T20:00:00Z" };
    expect(themeSinceLine(t, "Asia/Kolkata")).toBe("all since 20 Nov");
    expect(themeSinceLine(t, "America/New_York")).toBe("all since 19 Nov");
    expect(themeSinceLine({ ...t, recentCount: 4 }, "Asia/Kolkata")).toBeNull();
    expect(themeSinceLine({ ...t, trend: "steady" }, "Asia/Kolkata")).toBeNull();
    expect(themeSinceLine({ ...t, firstMentionAt: null }, "Asia/Kolkata")).toBeNull();
  });
});
