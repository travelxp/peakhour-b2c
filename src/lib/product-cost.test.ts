import { describe, expect, it } from "vitest";
import { costCell, costDecimals, costOwnerName, costReadOf, costReadWorked, missingCostItems } from "./product-cost";

describe("a missing cost is claimed only when the cost read worked", () => {
  it("page 1 carries the count when the read worked; no count means it failed, and then nothing is missing or zero", () => {
    expect(costReadWorked({ missingCostCount: 0 })).toBe(true);
    expect(costReadWorked({ missingCostCount: 23 })).toBe(true);
    expect(costReadWorked({})).toBe(false);
    expect(costReadWorked(undefined)).toBe(false);
  });
  it("a null cost is missing with the count, loading while page 1 is out, unknown once it failed; 0 is a real cost", () => {
    expect(costCell({ unitCost: null }, "worked")).toEqual({ kind: "missing" });
    expect(costCell({ unitCost: null }, "loading")).toEqual({ kind: "loading" });
    expect(costCell({ unitCost: null }, "failed")).toEqual({ kind: "unknown" });
    expect(costCell({ unitCost: undefined }, "failed")).toEqual({ kind: "unknown" });
    expect(costCell({ unitCost: 0 }, "worked")).toEqual({ kind: "known", amount: 0 });
    expect(costCell({ unitCost: 12.5 }, "failed")).toEqual({ kind: "known", amount: 12.5 });
  });
  it("only a finished read without the count is a failure", () => {
    expect(costReadOf({ isPending: true, data: undefined })).toBe("loading");
    expect(costReadOf({ isPending: false, data: { missingCostCount: 4 } })).toBe("worked");
    expect(costReadOf({ isPending: false, data: {} })).toBe("failed");
    expect(costReadOf({ isPending: false, data: undefined })).toBe("failed");
  });
  it("a product that is not active is never called missing (the api's count is active products only)", () => {
    expect(costCell({ unitCost: null, status: "draft" }, "worked")).toEqual({ kind: "not_on_sale" });
    expect(costCell({ unitCost: null, status: "active" }, "worked")).toEqual({ kind: "missing" });
  });
  it("the Cost missing list is empty while loading and after a failure", () => {
    const items = [{ unitCost: null, status: "active" }, { unitCost: 3 }, { unitCost: null }, { unitCost: null, status: "draft" }];
    expect(missingCostItems(items, "worked")).toHaveLength(2);
    expect(missingCostItems(items, "failed")).toEqual([]);
    expect(missingCostItems(items, "loading")).toEqual([]);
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
