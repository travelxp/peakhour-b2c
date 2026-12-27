import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import { blockersFailure, composeFailure, conflictLine, offerSentences, previewFromError, quoteLapsed, quoteNotHonoured, seenConflictIds, type ComposeConflicts, type ComposePreview } from "@/lib/api/commerce-offers-compose";
import { salesProfitWords } from "@/lib/api/commerce-offers";

const money = (m: number, c: string | null) => `${c ?? ""}${(m / 100).toFixed(2)}`;
const base = { salesMinor: 200000, profitMinor: 100000, profitFeesIncluded: true, profitUnknownReason: null, currency: "INR" };

describe("salesProfitWords: profit is unknown, never zero", () => {
  it("states sales and profit, and says nothing extra when fees are in", () => {
    expect(salesProfitWords(base, money)).toEqual({ sales: "INR2000.00", profit: "INR1000.00", profitNote: null });
  });
  it("says 'before payment fees' when no fee is inside the figure", () => {
    expect(salesProfitWords({ ...base, profitFeesIncluded: false }, money).profitNote).toBe("Before payment fees");
  });
  it("a measured zero is shown as a zero", () => {
    expect(salesProfitWords({ ...base, salesMinor: 0, profitMinor: 0 }, money).profit).toBe("INR0.00");
  });
  it("a null profit is 'Not known yet' with the reason, never 0", () => {
    const w = salesProfitWords({ ...base, profitMinor: null, profitUnknownReason: "no_cost" }, money);
    expect(w.profit).toBe("Not known yet");
    expect(w.profitNote).toContain("what your products cost");
    expect(salesProfitWords({ currency: "INR" }, money)).toEqual({ sales: "Not known yet", profit: "Not known yet", profitNote: null });
  });
});

describe("the composer's sentences", () => {
  const item = { id: "d1", title: "Winter sale", method: "automatic" as const, endsAt: null, scope: "these_products" as const, combines: false };
  it("a clash line says whether it adds to the offer", () => {
    expect(conflictLine(item)).toContain("does not add to this offer");
    expect(conflictLine({ ...item, combines: true })).toContain("adds to this offer");
    expect(conflictLine({ ...item, combines: null })).not.toContain("add");
  });
  it("sends back every id shown (the api's full list when it has one)", () => {
    const c: ComposeConflicts = { state: "checked", items: [item], ids: ["d1", "d2"] };
    expect(seenConflictIds(c)).toEqual(["d1", "d2"]);
    expect(seenConflictIds({ state: "checked", items: [item] })).toEqual(["d1"]);
    expect(seenConflictIds({ state: "not_checked" })).toEqual([]);
    expect(seenConflictIds(undefined)).toEqual([]);
  });
  it("a refused call says what happened and that nothing was charged", () => {
    expect(composeFailure(new ApiError("COMBINED_BELOW_FLOOR", "Your Shopify discount combines. Nothing was saved. You were not charged.", 422))).toContain("not charged");
    expect(composeFailure(new ApiError("CREDITS_EXHAUSTED", "x", 429))).toContain("no Peaks left");
    expect(composeFailure(new Error("boom"))).not.toContain("not charged");
  });
  it("an approval that changed the numbers carries the new preview", () => {
    const preview = { sessionId: "s" };
    const refine = { editsLeft: 3 };
    expect(previewFromError(new ApiError("PREVIEW_CHANGED", "m", 409, undefined, { preview, refine }))).toEqual({ preview, refine });
    expect(previewFromError(new ApiError("CONFLICT_CHANGED", "m", 409))).toBeNull();
    expect(previewFromError(new ApiError("OTHER", "m", 409, undefined, { preview, refine }))).toBeNull();
  });
});

describe("CM-OFFERS review round 2 sentences", () => {
  it("a 403 uses the api's own sentence", () => {
    expect(composeFailure(new ApiError("NOT_AUTHORISED", "Only an owner or admin can approve an offer.", 403))).toBe("Only an owner or admin can approve an offer.");
    expect(composeFailure(new ApiError("X", "", 403))).toBe("You do not have permission to do that.");
  });
  it("the end date comes from the caller's shared date helper, never the browser's", () => {
    const item = { id: "d1", title: "Winter sale", method: "code" as const, endsAt: "2026-12-31T10:00:00Z", scope: "whole_order" as const, combines: null };
    expect(conflictLine(item, () => "31 Dec")).toContain("code, ends 31 Dec");
    expect(conflictLine(item)).not.toContain("ends");
  });
  it("the offer's sentences are the api's, with a plain fallback", () => {
    const p = { title: "T", depthPercent: 20, window: { read: "Fri to Sun" }, lines: { what: "W", windowLine: "Starts now", capLine: "No cap" }, whereShown: { label: null, lines: ["a"] } } as unknown as ComposePreview;
    expect(offerSentences(p)).toEqual({ what: "W", window: "Starts now", cap: "No cap", where: ["a"] });
    expect(offerSentences({ title: "T", depthPercent: 20, window: { read: "Fri" } } as unknown as ComposePreview)).toEqual({ what: "T: 20% off", window: "Fri", cap: null, where: [] });
  });
  it("blockers: NOT_SUPPORTED has no retry, anything else does", () => {
    expect(blockersFailure(new ApiError("NOT_SUPPORTED", "x", 409)).retry).toBe(false);
    expect(blockersFailure(new Error("x")).retry).toBe(true);
  });
  it("a quote lapses at its expiry; QUOTE_NOT_HONOURED is recognised", () => {
    expect(quoteLapsed({ peaks: 1, free: false, token: "t", expiresAt: 100 }, 100)).toBe(true);
    expect(quoteLapsed({ peaks: 1, free: false, token: "t", expiresAt: 101 }, 100)).toBe(false);
    expect(quoteLapsed({ peaks: 1, free: false, token: "t", expiresAt: null }, 100)).toBe(false);
    expect(quoteNotHonoured(new ApiError("QUOTE_NOT_HONOURED", "m", 409))).toBe(true);
    expect(quoteNotHonoured(new Error("x"))).toBe(false);
  });
  it("says so when an order was shared with another offer", () => {
    const w = salesProfitWords({ salesMinor: 100, profitMinor: 50, profitFeesIncluded: true, profitUnknownReason: null, currency: "INR", overlapsOtherOffers: true }, (m) => String(m));
    expect(w.overlapNote).toContain("overlaps");
    expect(salesProfitWords({ salesMinor: 100, profitMinor: 50, profitFeesIncluded: true, profitUnknownReason: null, currency: "INR" }, (m) => String(m))).not.toHaveProperty("overlapNote");
  });
  it("profit has words for the two reasons that had none", () => {
    expect(salesProfitWords({ ...base, profitMinor: null, profitUnknownReason: "too_many_orders" }, money).profitNote).toBeTruthy();
    expect(salesProfitWords({ ...base, profitMinor: null, profitUnknownReason: "not_measured" }, money).profitNote).toBeTruthy();
  });
});
