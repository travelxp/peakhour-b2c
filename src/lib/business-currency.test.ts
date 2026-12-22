import { describe, expect, it } from "vitest";
import { formatCurrency, formatNumber, numberLocaleForCountry } from "./locale";

describe("one business currency (A1-14)", () => {
  it("never guesses USD: with no currency known the amount is a plain number", () => {
    const text = formatCurrency(1234.5, null, null);
    expect(text).not.toMatch(/\$|US|USD/);
    expect(text).toBe("1,234.5");
  });

  it("uses the business currency when the person chose none", () => {
    expect(formatCurrency(10, null, "GBP", "en-GB")).toBe("£10");
  });

  it("the person's own currency choice still wins", () => {
    expect(formatCurrency(10, { currency: "EUR" } as never, "GBP", "en-GB")).toMatch(/€/);
  });
});

describe("number locale default from the business country (A1-20)", () => {
  it("India groups in lakhs when the person chose nothing", () => {
    expect(formatNumber(1234567, null, undefined, numberLocaleForCountry("IN"))).toBe("12,34,567");
  });
  it("the person's number format beats the country", () => {
    expect(formatNumber(1234567, { numberFormat: "en-US" } as never, undefined, numberLocaleForCountry("IN"))).toBe("1,234,567");
  });
  it("an unlisted country leaves the browser default", () => {
    expect(numberLocaleForCountry("DE")).toBeUndefined();
  });
});
