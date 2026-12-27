import { describe, expect, it } from "vitest";
import { codOrdersPaths, percentOf, placedWords, statusTone, statusWords } from "./commerce-cod-orders";

describe("Commerce > Orders words and paths", () => {
  it("the page asks for the picker's days", () => {
    expect(codOrdersPaths.page(30)).toBe("/v1/commerce/cod-orders/page?days=30");
    expect(codOrdersPaths.page({ from: "2026-12-01", to: "2026-12-10" })).toBe("/v1/commerce/cod-orders/page?from=2026-12-01&to=2026-12-10");
  });

  it("status words are the design's", () => {
    expect(statusWords({ kind: "waiting", worthChecking: null })).toBe("Waiting for a reply");
    expect(statusWords({ kind: "confirmed", how: "paid_online" })).toBe("Paid online instead");
    expect(statusWords({ kind: "confirmed", how: "whatsapp" })).toBe("Confirmed");
  });

  it("a status has a tone besides its word", () => {
    expect(statusTone({ kind: "confirmed", how: "whatsapp" })).toBe("ok");
    expect(statusTone({ kind: "confirmed", how: "paid_online" })).toBe("info");
    expect(statusTone({ kind: "cancelled" })).toBe("crit");
    expect(statusTone({ kind: "waiting", worthChecking: null })).toBe("med");
  });

  it("a share of nothing is no share, never 0%", () => {
    expect(percentOf(131, 164)).toBe(80);
    expect(percentOf(5, 0)).toBeNull();
    expect(percentOf(5, null)).toBeNull();
    expect(percentOf(0, 40)).toBe(0);
  });

  it("when an order was placed", () => {
    const now = new Date(Date.UTC(2026, 11, 21, 15, 0)); // the held business zone is UTC in a unit test
    expect(placedWords(new Date(Date.UTC(2026, 11, 21, 11, 2)).toISOString(), now)).toMatch(/^today \d\d:\d\d$/);
    expect(placedWords(new Date(Date.UTC(2026, 11, 20, 23, 0)).toISOString(), now)).toBe("yesterday");
    // midnight reads 00:05, never 24:05
    expect(placedWords(new Date(Date.UTC(2026, 11, 21, 0, 5)).toISOString(), now)).toBe("today 00:05");
    expect(placedWords(new Date(Date.UTC(2026, 11, 3, 9, 0)).toISOString(), now)).toMatch(/3/);
    expect(placedWords(null, now)).toBe("-");
    expect(placedWords("nonsense", now)).toBe("-");
  });
});
