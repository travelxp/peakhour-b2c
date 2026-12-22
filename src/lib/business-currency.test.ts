import { describe, expect, it } from "vitest";
import { formatCurrency, formatNumber, numberLocaleForCountry } from "./locale";

describe("one business currency (A1-14)", () => {
  it("never guesses USD: with no currency known the amount is a plain number", () => {
    const text = formatCurrency(1234.5, null, null, "en-US");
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
  it("an unlisted country has no locale of its own, so the figure reads en-US (never the browser's)", () => {
    expect(numberLocaleForCountry("DE")).toBeUndefined();
    expect(formatNumber(1234567, null, undefined, numberLocaleForCountry("DE"))).toBe("1,234,567");
  });
});

describe("one number locale everywhere (review round 1)", () => {
  it("money and counts with no choice and no country read en-US, never the browser's", async () => {
    const { numberLocale, setNumberLocale } = await import("./number-format");
    setNumberLocale(undefined);
    expect(numberLocale()).toBe("en-US");
    const { formatMoney } = await import("./support-results");
    expect(formatMoney(1234567.5, "USD")).toBe("$1,234,567.50");
    setNumberLocale("en-IN");
    expect(formatMoney(1234567.5, "INR")).toContain("12,34,567.50");
    setNumberLocale(undefined);
  });
  it("the Indian switch reads the effective state (country default included) and off saves an explicit Western value", async () => {
    const { effectiveNumberFormat, isIndianFormat, WESTERN_NUMBER_FORMAT } = await import("./settings-general");
    expect(isIndianFormat(effectiveNumberFormat(undefined, numberLocaleForCountry("IN")))).toBe(true);
    expect(isIndianFormat(effectiveNumberFormat(WESTERN_NUMBER_FORMAT, numberLocaleForCountry("IN")))).toBe(false);
  });
});
