import { describe, expect, it } from "vitest";
import { COST_BAD, TAX_RATE_BAD, TAX_TWO_DECIMALS, parseCostInput, parseTaxRateInput, writeFailureSentence } from "./commerce-settings-words";

describe("parseTaxRateInput", () => {
  it("takes a plain percentage, with or without the sign, and 0 is a real answer", () => {
    expect(parseTaxRateInput("18")).toEqual({ ok: true, value: 18 });
    expect(parseTaxRateInput(" 12.5 % ")).toEqual({ ok: true, value: 12.5 });
    expect(parseTaxRateInput("0")).toEqual({ ok: true, value: 0 });
    expect(parseTaxRateInput("100")).toEqual({ ok: true, value: 100 });
  });
  it("refuses nothing typed, text, negatives and over 100 with the one sentence", () => {
    for (const bad of ["", "  ", "abc", "-1", "100.01", "101", "1e2", "5,5"]) expect(parseTaxRateInput(bad), bad).toEqual({ ok: false, error: TAX_RATE_BAD });
  });
  it("refuses a third decimal rather than rounding it", () => {
    expect(parseTaxRateInput("5.125")).toEqual({ ok: false, error: TAX_TWO_DECIMALS });
  });
});

describe("parseCostInput", () => {
  it("keeps the typed digits as a string, so 12.50 is never turned into 12.5 by the browser", () => {
    expect(parseCostInput("12.50", 2)).toEqual({ ok: true, value: "12.50" });
    expect(parseCostInput("0", 2)).toEqual({ ok: true, value: "0" });
  });
  it("respects the currency's minor units: no extra places, whole numbers for a zero-decimal currency", () => {
    expect(parseCostInput("12.505", 2).ok).toBe(false);
    expect(parseCostInput("1200.5", 0)).toEqual({ ok: false, error: "This currency has no decimals; enter a whole number." });
    expect(parseCostInput("1200", 0)).toEqual({ ok: true, value: "1200" });
    expect(parseCostInput("1.234", 3)).toEqual({ ok: true, value: "1.234" });
  });
  it("refuses nothing typed, signs and separators", () => {
    for (const bad of ["", "-3", "1,000", "12.", ".5", "abc"]) expect(parseCostInput(bad, 2), bad).toEqual({ ok: false, error: COST_BAD });
  });
});

describe("writeFailureSentence", () => {
  const opts = { forbidden: "Only an owner or admin.", fallback: "Try again." };
  it("maps the statuses to words, and trusts the api's own sentence on a 400, 404 or 409", () => {
    expect(writeFailureSentence({ status: 403, message: "raw" }, opts)).toBe("Only an owner or admin.");
    expect(writeFailureSentence({ status: 409, message: "Cost per item is set in Shopify." }, opts)).toBe("Cost per item is set in Shopify.");
    expect(writeFailureSentence({ status: 400, message: "Enter the tax percentage." }, opts)).toBe("Enter the tax percentage.");
    expect(writeFailureSentence({ status: 401 }, opts)).toMatch(/Sign in again/);
  });
  it("never shows a raw server message for a 5xx or an unknown error", () => {
    expect(writeFailureSentence({ status: 503, message: "upstream connect error" }, opts)).toBe("Try again.");
    expect(writeFailureSentence(new Error("boom"), opts)).toBe("Try again.");
    expect(writeFailureSentence(null, opts)).toBe("Try again.");
  });
});
