import { describe, it, expect } from "vitest";
import { isStockNotCounted, stockPhrase, coverPhrase, stockNotCountedNote, attentionRow, STOCK_NOT_COUNTED_LABEL } from "./stock-count";

describe("stock not counted (CF-7)", () => {
  it("only an explicit false is not counted; an api that predates the field reads as counted", () => {
    expect(isStockNotCounted({ stockKnown: false })).toBe(true);
    expect(isStockNotCounted({ stockKnown: true })).toBe(false);
    expect(isStockNotCounted({})).toBe(false);
  });

  it("says 'Stock not counted', never in stock, out of stock or 0", () => {
    const s = stockPhrase({ stock: null, stockKnown: false });
    expect(s).toBe(STOCK_NOT_COUNTED_LABEL);
    expect(s).not.toMatch(/in stock|out of stock|\b0\b/i);
  });

  it("keeps the old words for counted stock", () => {
    expect(stockPhrase({ stock: 12, stockKnown: true })).toBe("12 in stock");
    expect(stockPhrase({ stock: 0, stockKnown: true })).toBe("0 in stock");
    expect(stockPhrase({ stock: null, stockKnown: true })).toBe("Stock untracked");
    expect(stockPhrase({ stock: 3 })).toBe("3 in stock");
    expect(stockPhrase({ stock: null })).toBe("Stock untracked");
  });

  it("quotes no cover for a product whose stock is not counted", () => {
    expect(coverPhrase({ stockKnown: false, daysOfCover: 9 })).toBe("");
    expect(coverPhrase({ stockKnown: true, daysOfCover: 9 })).toBe(" · ~9d cover");
    expect(coverPhrase({ daysOfCover: null })).toBe("");
  });

  it("the note is one plain line, singular and plural, absent when there is nothing to say", () => {
    expect(stockNotCountedNote(12)).toBe("12 products don't track stock, so they are counted on sales alone.");
    expect(stockNotCountedNote(1)).toBe("1 product doesn't track stock, so it is counted on sales alone.");
    expect(stockNotCountedNote(1200)).toBe("1,200 products don't track stock, so they are counted on sales alone.");
    for (const v of [0, -3, 0.4, Number.NaN, Number.POSITIVE_INFINITY, undefined]) expect(stockNotCountedNote(v)).toBeNull();
  });

  it("an attention row: counted keeps its band chip, not counted goes neutral with the band in the detail", () => {
    expect(attentionRow({ stock: 4, stockKnown: true, unitsSold: 9, daysOfCover: 13 }, "At risk")).toEqual({
      chip: "At risk",
      tone: "band",
      detail: "4 in stock · 9 sold · ~13d cover",
    });
    const nc = attentionRow({ stock: null, stockKnown: false, unitsSold: 0, daysOfCover: null }, "Slow / dead");
    expect(nc).toEqual({ chip: "Stock not counted", tone: "neutral", detail: "0 sold · sales band: Slow / dead" });
    expect(nc.detail).not.toMatch(/in stock|out of stock|cover|restock/i);
  });
});

import { salesReadNote, stockReadFailedNote } from "./stock-count";

describe("stockReadFailedNote (STOCK30)", () => {
  it("is null with nothing failed or nothing sent", () => {
    expect(stockReadFailedNote({})).toBeNull();
    expect(stockReadFailedNote({ stockReadFailed: { count: 0, items: [] } })).toBeNull();
  });
  it("says one product in the singular and names it; the unnamed rest are counted", () => {
    expect(stockReadFailedNote({ stockReadFailed: { count: 1, items: [{ sourceProductId: "a", title: "Tee" }] } })).toMatchObject({ names: ["Tee"], more: 0, text: expect.stringContaining("Couldn't read stock for 1 product.") });
    expect(stockReadFailedNote({ stockReadFailed: { count: 3, items: [{ sourceProductId: "a", title: "Tee" }] } })?.more).toBe(2);
  });
});

describe("salesReadNote (STOCK30)", () => {
  const base = { windowDays: 30 };
  it("says nothing on an old api or a complete read", () => {
    expect(salesReadNote({ ...base })).toBeNull();
    expect(salesReadNote({ ...base, sales: { paidOrders: 3, unitsUnmatched: 0, unitsElsewhere: 0, read: "complete" }, unitsSold: 5 })).toBeNull();
  });
  it("no paid orders: says so, and names orders waiting for payment", () => {
    expect(salesReadNote({ ...base, sales: { paidOrders: 0, unitsUnmatched: 0, unitsElsewhere: 0, read: "none" }, awaitingPaymentOrders: 2 })?.text).toMatch(/2 orders are waiting for payment/);
    expect(salesReadNote({ ...base, sales: { paidOrders: 0, unitsUnmatched: 0, unitsElsewhere: 0, read: "none" } })?.text).toBe("No paid orders in the last 30 days, so no product has a selling pace yet.");
  });
  it("paid orders but nothing matched: never reads as zero sales", () => {
    const n = salesReadNote({ ...base, sales: { paidOrders: 3, unitsUnmatched: 4, unitsElsewhere: 0, read: "partial" }, unitsSold: 0 });
    expect(n?.tone).toBe("warn");
    expect(n?.text).toMatch(/3 paid orders .* none could be matched/);
  });
  it("partly matched: counts the loose units", () => {
    expect(salesReadNote({ ...base, sales: { paidOrders: 3, unitsUnmatched: 1, unitsElsewhere: 2, read: "partial" }, unitsSold: 5 })?.text).toMatch(/3 units on your 3 paid orders/);
  });
});

describe("salesReadNote: round 1 (STOCK30)", () => {
  const s = (over: object) => ({ paidOrders: 3, unitsUnmatched: 0, unitsElsewhere: 0, ordersWithoutLines: 0, read: "partial" as const, ...over });
  it("a cut catalogue with every sale matched says how many were scanned, never '0 units'", () => {
    const t = salesReadNote({ windowDays: 30, sales: s({}), truncated: true, scanned: 2000, unitsSold: 4 }, (n) => n.toLocaleString("en-US"))?.text ?? "";
    expect(t).toContain("Only the first 2,000 products were scanned");
    expect(t).not.toMatch(/\b0 units?\b/);
  });
  it("orders waiting for payment are said on a complete read and a partial one too", () => {
    expect(salesReadNote({ windowDays: 30, sales: s({ read: "complete" }), awaitingPaymentOrders: 8, unitsSold: 3 })?.text).toMatch(/8 orders are waiting for payment/);
    expect(salesReadNote({ windowDays: 30, sales: s({ unitsUnmatched: 2 }), awaitingPaymentOrders: 1, unitsSold: 3 })?.text).toMatch(/1 order is waiting for payment/);
    expect(salesReadNote({ windowDays: 30, sales: s({ read: "complete" }), unitsSold: 3 })).toBeNull();
  });
  it("paid orders with no lines are named", () => {
    expect(salesReadNote({ windowDays: 30, sales: s({ ordersWithoutLines: 3 }), unitsSold: 2 })?.text).toMatch(/3 paid orders have no product lines/);
  });
  it("numbers follow the page's formatter", () => {
    expect(salesReadNote({ windowDays: 30, sales: s({ unitsUnmatched: 1500 }), unitsSold: 2 }, (n) => n.toLocaleString("en-US"))?.text).toContain("1,500 units");
  });
});
