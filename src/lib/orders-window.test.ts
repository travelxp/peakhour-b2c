import { describe, expect, it } from "vitest";
import { ordersWindowOf } from "./orders-window";

const NOW = new Date("2026-12-21T10:00:00Z");
const q = (s: string) => new URLSearchParams(s);

describe("the Orders page's window (the real resolveWindow, not a mock)", () => {
  it("no window param is the 30-day Commerce window, not the Console's 28", () => {
    expect(ordersWindowOf(q(""), NOW)).toEqual({ kind: "days", days: 30 });
    expect(ordersWindowOf(q("compare=off"), NOW)).toEqual({ kind: "days", days: 30 });
  });
  it("30d is the default preset; an old 28d link reads as 30 (28 is not a Commerce choice)", () => {
    expect(ordersWindowOf(q("window=30d"), NOW)).toEqual({ kind: "days", days: 30 });
    expect(ordersWindowOf(q("window=28d"), NOW)).toEqual({ kind: "days", days: 30 });
  });
  it("a preset in the URL is that preset", () => {
    expect(ordersWindowOf(q("window=7d"), NOW)).toEqual({ kind: "days", days: 7 });
    expect(ordersWindowOf(q("window=90d"), NOW)).toEqual({ kind: "days", days: 90 });
  });
  it("a custom range is that range; `to` never goes past today", () => {
    expect(ordersWindowOf(q("window=custom&from=2026-12-01&to=2026-12-10"), NOW)).toEqual({ kind: "range", from: "2026-12-01", to: "2026-12-10", days: 10 });
    expect(ordersWindowOf(q("window=custom&from=2026-12-15&to=2027-01-30"), NOW)).toEqual({ kind: "range", from: "2026-12-15", to: "2026-12-21", days: 7 });
    expect(ordersWindowOf(q("window=custom&from=2027-02-01&to=2027-02-05"), NOW)).toEqual({ kind: "range", from: "2026-12-21", to: "2026-12-21", days: 1 });
  });
  it("a custom range is at most 365 days: `from` moves up", () => {
    expect(ordersWindowOf(q("window=custom&from=2020-01-01&to=2026-12-10"), NOW)).toEqual({ kind: "range", from: "2025-12-11", to: "2026-12-10", days: 365 });
  });
  it("today is the given zone's day: in Kiritimati it is already the 22nd", () => {
    expect(ordersWindowOf(q("window=custom&from=2026-12-15&to=2027-03-01"), NOW, "Pacific/Kiritimati")).toEqual({ kind: "range", from: "2026-12-15", to: "2026-12-22", days: 8 });
    expect(ordersWindowOf(q("window=custom&from=2026-12-15&to=2027-03-01"), NOW, "UTC")).toEqual({ kind: "range", from: "2026-12-15", to: "2026-12-21", days: 7 });
  });
  it("a bad or reversed custom range, or an unknown window, is the default again", () => {
    expect(ordersWindowOf(q("window=custom&from=2026-12-10&to=2026-12-01"), NOW)).toEqual({ kind: "days", days: 30 });
    expect(ordersWindowOf(q("window=custom"), NOW)).toEqual({ kind: "days", days: 30 });
    expect(ordersWindowOf(q("window=bogus"), NOW)).toEqual({ kind: "days", days: 30 });
  });
});
