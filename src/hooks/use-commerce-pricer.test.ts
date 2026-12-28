import { describe, it, expect } from "vitest";
import { startBody, type PricingProposal } from "./use-commerce-pricer";

describe("startBody", () => {
  it("sends the products shown and the two prices each showed", () => {
    const shown = [{ sourceProductId: "a", currentPriceMinor: 100000, newPriceMinor: 90000 } as PricingProposal];
    expect(startBody(shown)).toEqual({ expectedSourceProductIds: ["a"], expectedPrices: [{ sourceProductId: "a", currentPriceMinor: 100000, newPriceMinor: 90000 }] });
  });
});
