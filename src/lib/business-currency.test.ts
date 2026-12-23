import { describe, expect, it, vi } from "vitest";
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

describe("review round 2: the number locale", () => {
  it("★INR with no person format and no known country reads Indian (en-IN), never en-US; a KNOWN non-Indian country keeps Western", async () => {
    const { numberLocale, setNumberLocale, fmtNum } = await import("./number-format");
    setNumberLocale(undefined, "INR");
    expect(numberLocale()).toBe("en-IN");
    expect(fmtNum(1234567)).toBe("12,34,567");
    expect(fmtNum(1234567, { style: "currency", currency: "INR", maximumFractionDigits: 0 })).toBe("₹12,34,567");
    // a known country (GB) sets its own locale; a known country with no listed locale is en-US: the INR hint never overrides either
    setNumberLocale("en-GB", "INR");
    expect(fmtNum(1234567)).toBe("1,234,567");
    setNumberLocale("en-US", "INR"); // what the provider passes for a known unlisted country (DE)
    expect(fmtNum(1234567)).toBe("1,234,567");
    // no currency and no country: en-US
    setNumberLocale(undefined);
    expect(fmtNum(1234567)).toBe("1,234,567");
  });

  it("★a component that never reads auth is told when the locale changes (useSyncExternalStore)", async () => {
    const { numberLocaleVersion, subscribeNumberLocale, setNumberLocale } = await import("./number-format");
    setNumberLocale("en-US");
    await Promise.resolve(); // let the earlier notice drain before subscribing
    const seen = vi.fn();
    const off = subscribeNumberLocale(seen);
    const before = numberLocaleVersion();
    setNumberLocale("en-IN");
    expect(numberLocaleVersion()).toBe(before + 1);
    await Promise.resolve();
    expect(seen).toHaveBeenCalledTimes(1);
    setNumberLocale("en-IN"); // no change: no notice
    await Promise.resolve();
    expect(seen).toHaveBeenCalledTimes(1);
    off();
    setNumberLocale(undefined);
  });

  it("no USD guess: a plain number in the inbox customer card and the plan merge", async () => {
    const { money } = await import("./inbox-customer");
    expect(money({ amount: "1499", currency: "" })).toBe("1,499");
    const { serverWords } = await import("./plan-merge");
    const words = serverWords(["the budget"], { currency: "", budget: 5000 } as never);
    expect(words[0]).toContain("5,000");
    expect(words[0]).not.toMatch(/\$|USD/);
  });

  it("formatStoreMoney honours the locale it was handed in both branches", async () => {
    const { formatStoreMoney } = await import("./home-overview");
    expect(formatStoreMoney(123456700, "INR", "en-US")).toBe("₹1,234,567");
    expect(formatStoreMoney(1234567, "ZZZZ", "en-IN")).toContain("12,345.67");
  });
});
