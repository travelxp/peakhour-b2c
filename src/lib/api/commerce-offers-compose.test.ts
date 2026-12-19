import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import { composeFailure, conflictLine, previewFromError, seenConflictIds, type ComposeConflicts } from "@/lib/api/commerce-offers-compose";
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
