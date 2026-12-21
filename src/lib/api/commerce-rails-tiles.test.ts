import { describe, expect, it } from "vitest";
import { livePagesWords, moneyWords, testWords, type RailRow, type PlacementsData } from "./commerce-rails";

const rail = (zoneId: string, over: Partial<RailRow> = {}): RailRow => ({
  zoneId, title: zoneId, railType: "bestsellers", context: "global",
  status: { kind: "live", label: "Live", tone: "success", published: true },
  rankingStrategy: null, refresh: { mode: "auto", lastRefreshedAt: null, nextRefreshAt: null }, productCount: 1, servingCount: 1, mirror: { state: "current", reason: null }, performance: null, ...over,
});

describe("moneyWords", () => {
  it("is the store's currency with two decimals", () => {
    expect(moneyWords(61200, "INR")).toMatch(/61,200\.00/);
    expect(moneyWords(5, null)).toBe("5.00");
    expect(moneyWords(5, "not-a-currency")).toBe("5.00");
  });
});

describe("livePagesWords", () => {
  const links = { index: "", product: "", collection: "", cart: "" };
  const checked = (zones: Array<{ zoneId: string; placements: Array<{ template: string; state: string }> }>, productContextBlocks: unknown[] = []): PlacementsData => ({ checked: true, zones, unboundBlocks: [], unresolvedBlocks: [], productContextBlocks, editorLinks: links });
  const p = checked([{ zoneId: "a", placements: [{ template: "index", state: "rendering" }, { template: "templates/cart.json", state: "placed_no_impressions" }] }]);
  const prod = (id: string) => rail(id, { context: "product" });

  it("names only the pages live rails are on", () => {
    expect(livePagesWords([rail("a")], p)).toBe("on home and cart pages");
    expect(livePagesWords([rail("a")], checked(p.checked ? p.zones : [], [{}]))).toBe("on home and cart pages");
    // a draft is on no page
    expect(livePagesWords([rail("a", { status: { kind: "draft", label: "Draft", tone: "info", published: false } })], p)).toBeNull();
  });

  it("names nothing until the theme has been read (a product rail included), as the Where column does", () => {
    expect(livePagesWords([prod("pctx")], undefined)).toBeNull();
    expect(livePagesWords([prod("pctx")], { checked: false })).toBeNull();
    expect(livePagesWords([rail("a")], { checked: false })).toBeNull();
    expect(livePagesWords([rail("a")], undefined)).toBeNull();
  });

  it("a product rail counts as the product page only when a product-context block is on the theme", () => {
    expect(livePagesWords([prod("pctx")], checked([]))).toBeNull();
    expect(livePagesWords([prod("pctx"), rail("a")], checked(p.checked ? p.zones : [], [{}]))).toBe("on product, home and cart pages");
  });

  it("a header, a site-wide section or the theme settings are not pages", () => {
    const odd = checked([{ zoneId: "a", placements: [{ template: "sections/header-group", state: "rendering" }, { template: "sections/footer-group", state: "rendering" }, { template: "config/settings_data.json", state: "rendering" }, { template: "customers/account", state: "rendering" }, { template: "collection", state: "rendering" }] }]);
    expect(livePagesWords([rail("a")], odd)).toBe("on collection pages");
    expect(livePagesWords([rail("a")], checked([{ zoneId: "a", placements: [{ template: "sections/header-group", state: "rendering" }] }]))).toBeNull();
  });
});

describe("testWords", () => {
  const arm = (rate: number | null, sessions = 400, impressions = 1000) => ({ sessions, impressions, clicks: 1, ctr: null, addToCartRate: rate, orders: 0, conversion: null });
  const t = (a: number | null, b: number | null, verdict: "b_ahead" | "a_ahead" | "not_enough_data", o: { split?: number; sa?: number; sb?: number; bar?: number | undefined } = {}) => ({
    splitPct: o.split ?? 50, arms: { a: arm(a, o.sa ?? 400), b: arm(b, o.sb ?? 400) }, result: { verdict, label: "", note: "", minSessionsPerArm: "bar" in o ? o.bar : 300 },
  });
  const SPLIT = "50% of shoppers see the current shelf, 50% the new one.";

  it("before a verdict: add to cart so far, once both arms meet the api's own bar", () => {
    expect(testWords(t(0.05, 0.053, "not_enough_data"))).toBe(`${SPLIT} Add to cart is 6% higher on the new shelf so far; too early to call.`);
    expect(testWords(t(0.05, 0.04, "not_enough_data"))).toContain("20% lower on the new shelf so far; too early to call.");
    expect(testWords(t(0.05, 0.05, "not_enough_data"))).toContain("the same on both shelves so far; too early to call.");
  });

  it("below the bar, or with no bar known, there is no figure at all", () => {
    expect(testWords(t(0.05, 0.06, "not_enough_data", { sb: 299 }))).toBe(`${SPLIT} Too early to call.`);
    expect(testWords(t(0.05, 0.06, "not_enough_data", { sa: 10 }))).toBe(`${SPLIT} Too early to call.`);
    expect(testWords(t(0.05, 0.06, "not_enough_data", { bar: undefined }))).toBe(`${SPLIT} Too early to call.`);
    expect(testWords(t(null, null, "not_enough_data"))).toBe(`${SPLIT} Too early to call.`);
  });

  it("once the api has a verdict the sentence is that verdict alone, so it can never contradict itself", () => {
    // add to cart is LOWER on the new shelf while the verdict (orders per session) says it is ahead
    const s = testWords(t(0.05, 0.04, "b_ahead"));
    expect(s).toBe(`${SPLIT} The new shelf is ahead.`);
    expect(s).not.toContain("Add to cart");
    expect(testWords(t(0.05, 0.06, "a_ahead"))).toBe(`${SPLIT} The current shelf is ahead.`);
  });
});
