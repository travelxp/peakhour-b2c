import { describe, expect, it } from "vitest";
import { totalsWords } from "./offers-running";

const money = (m: number, c: string | null) => `${c}:${m / 100}`;
const n = (x: number) => String(x);

describe("orders and discount given on an offer card", () => {
  it("shows both against the spend limit", () => {
    expect(totalsWords({ orders: 21, discountGivenMinor: 48000, spendLimitMinor: 300000, currency: "INR" }, money, n)).toEqual({ orders: "21 orders", given: "INR:480 of INR:3000" });
  });
  it("a measured zero is zero", () => {
    expect(totalsWords({ orders: 0, discountGivenMinor: 0, spendLimitMinor: null, currency: "INR" }, money, n)).toEqual({ orders: "0 orders", given: "INR:0" });
    expect(totalsWords({ orders: 1, discountGivenMinor: 100, spendLimitMinor: null, currency: "INR" }, money, n).orders).toBe("1 order");
  });
  it("null is not known, never 0 and never free", () => {
    const w = totalsWords({ orders: null, discountGivenMinor: null, spendLimitMinor: null, currency: null }, money, n);
    expect(w).toEqual({ orders: "Not known yet", given: "Not known yet" });
    expect(totalsWords({ orders: 3, discountGivenMinor: null, spendLimitMinor: 300000, currency: "INR" }, money, n)).toEqual({ orders: "3 orders", given: "Not known yet, of INR:3000" });
  });
});
