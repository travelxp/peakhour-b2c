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
