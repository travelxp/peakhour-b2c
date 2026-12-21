import { describe, expect, it } from "vitest";
import { clicksDelta, livePagesWords, moneyWords, testWords, type RailRow, type PlacementsData } from "./commerce-rails";

const rail = (zoneId: string, over: Partial<RailRow> = {}): RailRow => ({
  zoneId, title: zoneId, railType: "bestsellers", context: "global",
  status: { kind: "live", label: "Live", tone: "success", published: true },
  rankingStrategy: null, refresh: { mode: "auto", lastRefreshedAt: null, nextRefreshAt: null }, productCount: 1, servingCount: 1, mirror: { state: "current", reason: null }, performance: null, ...over,
});
const placed = (zones: PlacementsData extends infer P ? P : never): PlacementsData => zones;

describe("clicksDelta", () => {
  it("compares with the window before, and says nothing when there is none", () => {
    expect(clicksDelta(2140, 1910)).toEqual({ value: "12%", tone: "good" });
    expect(clicksDelta(80, 100)).toEqual({ value: "20%", tone: "bad" });
    expect(clicksDelta(100, 100)).toEqual({ value: "0%", tone: "flat" });
    expect(clicksDelta(50, 0)).toBeNull();
  });
});

describe("moneyWords", () => {
  it("is the store's currency with two decimals", () => {
    expect(moneyWords(61200, "INR")).toMatch(/61,200\.00/);
    expect(moneyWords(5, null)).toBe("5.00");
    expect(moneyWords(5, "not-a-currency")).toBe("5.00");
  });
});

describe("livePagesWords", () => {
  const p = placed({ checked: true, zones: [{ zoneId: "a", placements: [{ template: "index", state: "rendering" }, { template: "cart", state: "placed_no_impressions" }] }, { zoneId: "d", placements: [{ template: "product", state: "rendering" }] }], unboundBlocks: [], unresolvedBlocks: [], productContextBlocks: [], editorLinks: { index: "", product: "", collection: "", cart: "" } });
  it("names only the pages live rails are on", () => {
    expect(livePagesWords([rail("a")], p)).toBe("on home and cart pages");
    expect(livePagesWords([rail("a"), rail("pctx", { context: "product" })], p)).toBe("on home, cart and product pages");
    // a draft is on no page; another rail's page is not named
    expect(livePagesWords([rail("a", { status: { kind: "draft", label: "Draft", tone: "info", published: false } })], p)).toBeNull();
    expect(livePagesWords([rail("a")], { checked: false })).toBeNull();
    expect(livePagesWords([rail("a")], undefined)).toBeNull();
  });
});

describe("testWords", () => {
  const arm = (rate: number | null, impressions = 1000) => ({ sessions: 100, impressions, clicks: 1, ctr: null, addToCartRate: rate, orders: 0, conversion: null });
  const t = (a: number | null, b: number | null, verdict: "b_ahead" | "a_ahead" | "not_enough_data", split = 50, ia = 1000) => ({ splitPct: split, arms: { a: arm(a, ia), b: arm(b) }, result: { verdict, label: "", note: "" } });
  it("says add to cart so far and whether it can call it", () => {
    expect(testWords(t(0.05, 0.053, "not_enough_data"))).toBe("50% of shoppers see the current shelf, 50% the new one. Add to cart is 6% higher on the new shelf so far; too early to call.");
    expect(testWords(t(0.05, 0.04, "a_ahead", 30))).toContain("Add to cart is 20% lower on the new shelf so far; the current shelf is ahead.");
    expect(testWords(t(0.05, 0.05, "b_ahead"))).toContain("the same on both shelves so far; the new shelf is ahead.");
  });
  it("shows no add-to-cart figure without views to base it on", () => {
    expect(testWords(t(null, null, "not_enough_data"))).toBe("50% of shoppers see the current shelf, 50% the new one. Too early to call.");
    expect(testWords(t(0.05, 0.06, "not_enough_data", 50, 0))).toContain("Too early to call.");
    expect(testWords(t(0.05, 0.06, "not_enough_data", 50, 0))).not.toContain("Add to cart");
  });
});
