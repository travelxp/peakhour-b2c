import { fmtNum } from "@/lib/number-format";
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
    : `${fmtNum(n)} products don't track stock, so they are counted on sales alone.`;
}

/** Products whose stock the last sync could not read (`InventorySummary.stockReadFailed`): `count` is all of them, `items` the first few by name. */
export interface StockReadFailedFacts {
  stockReadFailed?: { count: number; items: Array<{ sourceProductId: string; title: string }> };
}

/**
 * "Couldn't read stock for N products" with their names (STOCK30). An unread stock is unknown, never zero, so the page says so instead of showing a number it does not have. Null when nothing failed
 * (or the api sent nothing). Names are the api's titles; past the list "and N more" says how many are not named.
 */
export function stockReadFailedNote(d: StockReadFailedFacts, fmt: (n: number) => string = String): { text: string; names: string[]; more: number } | null {
  const f = d.stockReadFailed;
  if (!f || !Number.isFinite(f.count) || f.count <= 0) return null;
  const names = f.items.map((i) => i.title).filter((t) => t.length > 0);
  const more = Math.max(0, f.count - names.length);
  return { text: `Couldn't read stock for ${fmt(f.count)} ${f.count === 1 ? "product" : "products"}. Their stock is unknown, not zero, so they are judged on sales alone until the next sync reads them.`, names, more };
}

/** What the api says its sales read covered (`InventorySummary.sales`). */
export interface StockSalesFacts {
  sales?: { paidOrders: number; unitsUnmatched: number; unitsElsewhere: number; ordersWithoutLines?: number; read: "none" | "partial" | "complete" };
  awaitingPaymentOrders?: number;
  unitsSold?: number;
  truncated?: boolean;
  /** Products the scan covered (the catalogue is cut at the scan cap when `truncated`). */
  scanned?: number;
  windowDays: number;
}

/**
 * The one line that keeps Stock honest about sales (STOCK30). A product with real sales is never left reading as "no sales" without saying why:
 * nothing paid yet, orders waiting for payment, paid orders with no product lines, orders the read could not tie to these products, or a catalogue
 * too large to read whole. Null when the read was complete and nothing waits for payment (or the api sent nothing), so a healthy store sees no extra text.
 * `fmt` formats every number the way the page does (`useLocale().formatNumber`).
 */
export function salesReadNote(d: StockSalesFacts, fmt: (n: number) => string = String): { tone: "info" | "warn"; text: string } | null {
  const s = d.sales;
  if (!s) return null;
  const days = d.windowDays;
  const waiting = d.awaitingPaymentOrders ?? 0;
  const waitingText = waiting > 0 ? `${fmt(waiting)} ${waiting === 1 ? "order is" : "orders are"} waiting for payment, such as cash on delivery, and not counted as sold yet, so selling paces read low.` : "";
  if (s.read === "none") return { tone: "info", text: waiting > 0 ? `No paid orders in the last ${days} days. ${waitingText}` : `No paid orders in the last ${days} days, so no product has a selling pace yet.` };
  if (s.read === "complete") return waiting > 0 ? { tone: "info", text: waitingText } : null;
  const orders = `${fmt(s.paidOrders)} paid ${s.paidOrders === 1 ? "order" : "orders"}`;
  const loose = s.unitsUnmatched + s.unitsElsewhere;
  const empty = s.ordersWithoutLines ?? 0;
  const tail = waitingText ? ` ${waitingText}` : "";
  if (loose === 0 && empty === 0) {
    // only the catalogue was cut: every sale is matched, but products past the cut were not scored (never "0 units")
    return d.truncated ? { tone: "info", text: `Only the first ${fmt(d.scanned ?? 0)} products were scanned, so the rest of your catalogue is not scored here. The ones shown are counted correctly.${tail}` } : waitingText ? { tone: "info", text: waitingText } : null;
  }
  if ((d.unitsSold ?? 0) === 0) return { tone: "warn", text: `Your store has ${orders} in the last ${days} days, but none could be matched to the products below. Selling paces and days of stock here are not reliable.${tail}` };
  const parts: string[] = [];
  if (loose > 0) parts.push(`${fmt(loose)} ${loose === 1 ? "unit" : "units"} on your ${orders} could not be tied to a product below`);
  if (empty > 0) parts.push(`${fmt(empty)} paid ${empty === 1 ? "order has" : "orders have"} no product lines`);
  return { tone: "warn", text: `Sales are only partly matched: ${parts.join(", and ")}, so some products may sell faster than shown.${tail}` };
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
