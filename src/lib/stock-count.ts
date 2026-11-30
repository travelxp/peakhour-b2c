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
