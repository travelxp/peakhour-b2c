import { describe, expect, it } from "vitest";
import { priceLabel } from "./price";
import { costText } from "./confirm-action";

describe("priceLabel", () => {
  it("number, zero, up to, unknown", () => {
    expect(priceLabel(12)).toBe("· 12 Peaks");
    expect(priceLabel(1500)).toBe("· 1,500 Peaks");
    expect(priceLabel(0)).toBe("· free");
    expect(priceLabel({ upTo: 240 })).toBe("up to 240 Peaks");
    expect(priceLabel(undefined)).toBe("");
  });
  it("never puts a currency beside Peaks", () => {
    expect(priceLabel(40)).not.toMatch(/[₹£$]/);
  });
});

describe("costText", () => {
  it("drops the dot for a sentence and passes strings through", () => {
    expect(costText(12)).toBe("12 Peaks");
    expect(costText(0)).toBe("free");
    expect(costText({ upTo: 240 })).toBe("up to 240 Peaks");
    expect(costText("₹2,500 ad spend")).toBe("₹2,500 ad spend");
    expect(costText(undefined)).toBeUndefined();
  });
});
