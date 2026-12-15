import { describe, expect, it } from "vitest";
import { costCell, costDecimals, costOwnerName, costReadWorked, missingCostItems } from "./product-cost";

describe("a missing cost is claimed only when the cost read worked", () => {
  it("page 1 carries the count when the read worked; no count means it failed, and then nothing is missing or zero", () => {
    expect(costReadWorked({ missingCostCount: 0 })).toBe(true);
    expect(costReadWorked({ missingCostCount: 23 })).toBe(true);
    expect(costReadWorked({})).toBe(false);
    expect(costReadWorked(undefined)).toBe(false);
  });
  it("a null cost is missing with the count, unknown without it; 0 is a real cost", () => {
    expect(costCell({ unitCost: null }, true)).toEqual({ kind: "missing" });
    expect(costCell({ unitCost: null }, false)).toEqual({ kind: "unknown" });
    expect(costCell({ unitCost: undefined }, false)).toEqual({ kind: "unknown" });
    expect(costCell({ unitCost: 0 }, true)).toEqual({ kind: "known", amount: 0 });
    expect(costCell({ unitCost: 12.5 }, false)).toEqual({ kind: "known", amount: 12.5 });
  });
  it("the Cost missing list is empty when the read failed", () => {
    const items = [{ unitCost: null }, { unitCost: 3 }, { unitCost: null }];
    expect(missingCostItems(items, true)).toHaveLength(2);
    expect(missingCostItems(items, false)).toEqual([]);
  });
});

describe("words", () => {
  it("names Shopify as the owner of the field, anything else generically", () => {
    expect(costOwnerName("shopify")).toBe("Shopify");
    expect(costOwnerName("Shopify")).toBe("Shopify");
    expect(costOwnerName("woocommerce")).toBe("your store");
    expect(costOwnerName(null)).toBe("your store");
  });
  it("uses the store currency's own minor units", () => {
    expect(costDecimals("INR")).toBe(2);
    expect(costDecimals("JPY")).toBe(0);
    expect(costDecimals("KWD")).toBe(3);
  });
});
