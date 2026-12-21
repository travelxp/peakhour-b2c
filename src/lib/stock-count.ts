/**
 * Stock not counted (CF-7). The api marks a product whose stock nothing says (no variant rows and
 * stock not tracked) with `stockKnown: false` and `stock: null`. Such a product is treated as
 * sellable and banded on sales alone, so the page must say plainly that its stock is not counted:
 * never "in stock", never "out of stock", never "0 units", and never restock advice.
 *
 * Both fields are OPTIONAL on purpose: the SPA and the api deploy separately, and an api that
 * predates them sends neither. Absent means "counted", which is how every row read before.
 */

export const STOCK_NOT_COUNTED_LABEL = "Stock not counted";

/** What a stock row needs to say whether its stock is counted. */
export interface StockCountFacts {
  stock: number | null;
  stockKnown?: boolean;
}

/** True only when the api said the stock is not counted. Absent or true is counted. */
export function isStockNotCounted(item: { stockKnown?: boolean }): boolean {
  return item.stockKnown === false;
}

/** The stock half of a product row: "Stock not counted", "Stock untracked" (availability only) or "N in stock". */
export function stockPhrase(item: StockCountFacts): string {
  if (isStockNotCounted(item)) return STOCK_NOT_COUNTED_LABEL;
  return item.stock === null ? "Stock untracked" : `${item.stock} in stock`;
}

/** Cover reads only for a product whose stock is counted: no cover is ever quoted for one that is not. */
export function coverPhrase(item: { stockKnown?: boolean; daysOfCover: number | null }): string {
  if (isStockNotCounted(item) || item.daysOfCover === null) return "";
  return ` · ~${item.daysOfCover}d cover`;
}

/**
 * The one plain line under the stock card. Null when every product's stock is counted (or the api
 * sent nothing), so a store with nothing to explain sees no extra text. The card's numbers are the
 * bands and already include these products, so the line says how many of them are judged on sales alone.
 */
export function stockNotCountedNote(stockUnknown: number | undefined): string | null {
  if (typeof stockUnknown !== "number" || !Number.isFinite(stockUnknown) || stockUnknown <= 0) return null;
  const n = Math.floor(stockUnknown);
  if (n < 1) return null;
  return n === 1
    ? "1 product doesn't track stock, so it is counted on sales alone."
    : `${n.toLocaleString("en-US")} products don't track stock, so they are counted on sales alone.`;
}

/** What the api says its sales read covered (`InventorySummary.sales`). */
export interface StockSalesFacts {
  sales?: { paidOrders: number; unitsUnmatched: number; unitsElsewhere: number; read: "none" | "partial" | "complete" };
  awaitingPaymentOrders?: number;
  unitsSold?: number;
  windowDays: number;
}

/**
 * The one line that keeps Stock honest about sales (STOCK30). A product with real sales is never left reading as "no sales" without saying why:
 * nothing paid yet, orders waiting for payment, or paid orders the read could not tie to these products. Null when the read was complete
 * (or the api sent nothing), so a healthy store sees no extra text.
 */
export function salesReadNote(d: StockSalesFacts): { tone: "info" | "warn"; text: string } | null {
  const s = d.sales;
  if (!s) return null;
  const days = d.windowDays;
  if (s.read === "none") {
    const waiting = d.awaitingPaymentOrders ?? 0;
    return waiting > 0
      ? { tone: "info", text: `No paid orders in the last ${days} days. ${waiting} ${waiting === 1 ? "order is" : "orders are"} waiting for payment, such as cash on delivery, and not counted as sold yet, so selling paces read low.` }
      : { tone: "info", text: `No paid orders in the last ${days} days, so no product has a selling pace yet.` };
  }
  if (s.read === "partial") {
    const orders = `${s.paidOrders} paid ${s.paidOrders === 1 ? "order" : "orders"}`;
    if ((d.unitsSold ?? 0) === 0) return { tone: "warn", text: `Your store has ${orders} in the last ${days} days, but none could be matched to the products below. Selling paces and days of stock here are not reliable.` };
    const loose = s.unitsUnmatched + s.unitsElsewhere;
    return { tone: "warn", text: `Sales are only partly matched: ${loose} ${loose === 1 ? "unit" : "units"} on your ${orders} could not be tied to a product below, so some products may sell faster than shown.` };
  }
  return null;
}

/** How an attention row reads. `neutral` is the chip tone for a product whose stock is not counted: its band is not a stock verdict. */
export interface AttentionRowFacts {
  chip: string;
  tone: "band" | "neutral";
  detail: string;
}

/**
 * One row of "Needs attention". A counted product keeps its band chip. A product whose stock is not
 * counted gets the neutral "Stock not counted" chip and its sales band moves into the detail line, so
 * the band still shows but the chip never reads as a stock verdict.
 */
export function attentionRow(
  item: StockCountFacts & { unitsSold: number; daysOfCover: number | null },
  bandLabel: string,
): AttentionRowFacts {
  const notCounted = isStockNotCounted(item);
  return {
    chip: notCounted ? STOCK_NOT_COUNTED_LABEL : bandLabel,
    tone: notCounted ? "neutral" : "band",
    detail: notCounted
      ? `${item.unitsSold} sold · sales band: ${bandLabel}`
      : `${stockPhrase(item)} · ${item.unitsSold} sold${coverPhrase(item)}`,
  };
}
