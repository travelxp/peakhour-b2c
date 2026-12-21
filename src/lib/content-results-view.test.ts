import { describe, expect, it } from "vitest";
import type { SalesCredit, SalesWeek } from "@/lib/api/content-results";
import { dominantCurrency, followerTile, leadsCell, moneyLabel, naFromApi, salesCell, salesComparable, salesTile, salesTrend } from "./content-results-view";

const inr = (amount: string) => ({ currency: "INR", amount });
const wk = (weekStart: string, money: SalesWeek["money"], orders = 1): SalesWeek => ({ weekStart, orders, money });

describe("moneyLabel", () => {
  it("keeps the amount's own decimals and the currency's symbol", () => {
    expect(moneyLabel([inr("41200.50")])).toBe("₹41,200.50");
    expect(moneyLabel([{ currency: "JPY", amount: "1000" }])).toBe("¥1,000");
    expect(moneyLabel([{ currency: "USD", amount: "20.00" }])).toBe("$20.00");
  });
  it("shows two currencies side by side, never added", () => {
    expect(moneyLabel([inr("599.75"), { currency: "USD", amount: "20.00" }])).toBe("₹599.75 · $20.00");
  });
  it("is empty for no money and survives a currency code the runtime does not know", () => {
    expect(moneyLabel([])).toBe("");
    expect(moneyLabel([{ currency: "ZZZ", amount: "5.00" }])).toContain("5.00");
  });
});

describe("the sales trend", () => {
  it("draws the currency with the most money and names the ones it left out", () => {
    const weeks = [wk("2026-11-02", [inr("500.00"), { currency: "USD", amount: "20.00" }]), wk("2026-11-09", [inr("250.00")])];
    expect(dominantCurrency(weeks)).toBe("INR");
    const t = salesTrend(weeks);
    expect(t?.currency).toBe("INR");
    expect(t?.points).toEqual([{ date: "2026-11-02", value: 500 }, { date: "2026-11-09", value: 250 }]);
    expect(t?.omitted).toEqual(["USD"]);
  });
  it("is null with no sales", () => {
    expect(salesTrend([])).toBeNull();
  });
});

describe("the sales tile", () => {
  const now: SalesCredit = { orders: 3, money: [inr("1000.00")] };
  it("says why there is no number while no order was ever credited, never 0", () => {
    const t = salesTile({ sales: null, salesReason: "no_credited_orders_yet" });
    expect(t.kind).toBe("na");
    expect(t.kind === "na" && t.reason).toBe("Not available yet: no order has come from a Peakhour post link yet");
  });
  it("shows 0 only once an order was credited at some time", () => {
    expect(salesTile({ sales: { now: { orders: 0, money: [] }, prev: null }, salesReason: null })).toMatchObject({ kind: "value", value: "0", orders: 0 });
  });
  it("shows the money and the order count, and a comparison only in one shared currency", () => {
    expect(salesTile({ sales: { now, prev: { orders: 2, money: [inr("800.00")] } }, salesReason: null })).toMatchObject({ kind: "value", value: "₹1,000.00", orders: 3, compare: { now: 1000, prev: 800 } });
    expect(salesComparable(now, { orders: 1, money: [{ currency: "USD", amount: "5.00" }] })).toBeNull();
    expect(salesComparable({ orders: 2, money: [inr("1.00"), { currency: "USD", amount: "1.00" }] }, { orders: 1, money: [inr("1.00")] })).toBeNull();
    expect(salesComparable(now, null)).toBeNull();
  });
});

describe("api reasons and followers", () => {
  it("words an api reason as a Not available yet line without a doubled full stop", () => {
    expect(naFromApi("No lead records the post it came from yet.")).toBe("Not available yet: no lead records the post it came from yet");
  });
  it("shows the newest count and its change, or says it has not been read", () => {
    expect(followerTile({ platform: "linkedin", points: [], latest: 4812, change: 132, reason: null }, "LinkedIn")).toEqual({ value: 4812, change: 132 });
    expect(followerTile({ platform: "linkedin", points: [], latest: 40, change: null, reason: "too_few_days" }, "LinkedIn")).toEqual({ value: 40, change: null });
    expect(followerTile({ platform: "linkedin", points: [], latest: null, change: null, reason: "no_reads" }, "LinkedIn")).toEqual({ na: "Not available yet: LinkedIn's follower count has not been read yet" });
    expect(followerTile(undefined, "Facebook")).toHaveProperty("na");
  });
});

describe("the channel table's Leads and Sales cells", () => {
  const leads = (byChannel?: Record<string, number>) => ({ leads: byChannel ? { now: 3, prev: null, byChannel } : null });
  it("Leads: a real 0 for an app that counts them, Not counted for one that does not, a failed read is an error and a pending one is loading", () => {
    expect(leadsCell(leads({ linkedin: 2, x: 0 }), false, "linkedin")).toEqual({ kind: "number", value: 2 });
    expect(leadsCell(leads({ linkedin: 2, x: 0 }), false, "x")).toEqual({ kind: "number", value: 0 });
    expect(leadsCell(leads({ linkedin: 2 }), false, "tiktok")).toEqual({ kind: "none", text: "Not counted" });
    expect(leadsCell(leads(), false, "linkedin")).toEqual({ kind: "none", text: "Not counted" });
    expect(leadsCell(undefined, true, "linkedin")).toEqual({ kind: "error" });
    expect(leadsCell(undefined, false, "linkedin")).toEqual({ kind: "loading" });
  });
  const credit = { orders: 2, money: [{ currency: "INR", amount: "41200.00" }] };
  it("Sales: the credited orders of that channel; 0 once any order was ever credited; None yet before; an error is not a 0", () => {
    const r = { sales: { now: credit, prev: null }, salesByChannel: { linkedin: credit } };
    expect(salesCell(r, false, "linkedin")).toEqual({ kind: "money", sales: credit });
    expect(salesCell(r, false, "x")).toEqual({ kind: "number", value: 0 });
    expect(salesCell({ sales: null, salesByChannel: {} }, false, "x")).toEqual({ kind: "none", text: "None yet" });
    expect(salesCell(undefined, true, "x")).toEqual({ kind: "error" });
  });
});

describe("a channel's sales under its alias", () => {
  it("reads twitter as x and adds the two, per currency, exactly", () => {
    const r = {
      sales: { now: { orders: 3, money: [] }, prev: null } as never,
      salesByChannel: {
        twitter: { orders: 1, money: [{ currency: "INR", amount: "0.10" }] },
        x: { orders: 2, money: [{ currency: "INR", amount: "0.20" }, { currency: "USD", amount: "5.00" }] },
      },
    };
    expect(salesCell(r, false, "x")).toEqual({ kind: "money", sales: { orders: 3, money: [{ currency: "INR", amount: "0.30" }, { currency: "USD", amount: "5.00" }] } });
    expect(salesCell(r, false, "linkedin")).toEqual({ kind: "number", value: 0 });
  });
});

describe("a failed leads read", () => {
  it("is an error in every row, not Not counted", () => {
    expect(leadsCell({ leads: null, leadsFailed: true }, false, "linkedin")).toEqual({ kind: "error" });
    expect(leadsCell({ leads: null, leadsFailed: false }, false, "linkedin")).toEqual({ kind: "none", text: "Not counted" });
  });
});
