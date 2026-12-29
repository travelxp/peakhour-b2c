import { describe, expect, it } from "vitest";
import { isSmallPhoto, noMatchText, priceText, stockText } from "./product-selector-view";

describe("product selector words", () => {
  it("never calls unknown stock in or out", () => {
    expect(stockText({ state: "unknown", quantity: 4 })).toBeNull();
    expect(stockText({ state: "out", quantity: 0 })).toBe("Out of stock");
    expect(stockText({ state: "in" })).toBe("In stock");
  });
  it("shows a range when the variants differ, in the currency's own minor units", () => {
    expect(priceText({ priceMinor: 500, maxPriceMinor: 900, currency: "JPY" })).toContain("to");
    expect(priceText({ priceMinor: 500, currency: "JPY" })).toContain("500");
    expect(priceText({})).toBeNull();
  });
  it("marks a photo small only when both sides are known and under 600", () => {
    expect(isSmallPhoto({ url: "u", width: 500, height: 400 })).toBe(true);
    expect(isSmallPhoto({ url: "u", width: 500, height: 800 })).toBe(false);
    expect(isSmallPhoto({ url: "u" })).toBe(false);
  });
  it("says which limits left nothing", () => {
    expect(noMatchText({ words: ["x"] }, "INR")).toBe("Nothing has that name. Try other words.");
    expect(noMatchText({ words: ["x"], priceMax: 100000, inStock: true }, "INR")).toBe("Nothing is under ₹1,000 and in stock with that name. Remove a filter above to widen the search.");
  });
});
