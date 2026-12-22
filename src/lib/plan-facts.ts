import type { PlanCoverAnswer, PlanCoverProduct, ProfitGuardAnswer } from "@/lib/api/campaign-plan";

/**
 * The words the plan page says about the plan's products and its limit per order (CAMPNEW). Pure: the api's figures in, one sentence out. Nothing here makes a figure up: a product with no
 * sales has no days of stock to say, a store that does not count a product's stock is said to be uncounted, and a limit with nothing under it is not worded at all.
 */

const MAX_NAMED = 3;

/** "A", "A and B", "A, B and C", "A, B, C and 2 more". */
export function listWords(names: readonly string[], max = MAX_NAMED): string {
  const shown = names.slice(0, max);
  const rest = names.length - shown.length;
  if (rest > 0) return `${shown.join(", ")} and ${rest} more`;
  if (shown.length <= 1) return shown[0] ?? "";
  return `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}`;
}

/** The names of the plan's products, or none when the plan has no products or they could not be read. */
export function productNames(cover: PlanCoverAnswer | undefined): string[] {
  return (cover?.products ?? []).map((p) => p.title).filter((t) => t.trim() !== "");
}

const daysWord = (n: number): string => (n < 1 ? "under a day" : `${Math.round(n)} ${Math.round(n) === 1 ? "day" : "days"}`);

/** One product's stock in words. */
export function coverWords(p: PlanCoverProduct): string {
  if (!p.stockKnown) return `${p.title}: stock is not counted`;
  if (!p.inStock) return `${p.title}: out of stock`;
  if (p.daysOfCover === null) return `${p.title}: no recent sales to measure it by`;
  return `${daysWord(p.daysOfCover)} of ${p.title}`;
}

/**
 * "Today: 41 days of Festive hamper, 26 of Corporate box": the products whose cover is a number, shortest first named last, then the ones with no number said apart.
 * Null when there is nothing to say (no products).
 */
export function coverLine(cover: PlanCoverAnswer | undefined): string | null {
  const products = cover?.products ?? [];
  if (products.length === 0 && (cover?.missing.length ?? 0) === 0) return null;
  const counted = products.filter((p) => p.stockKnown && p.inStock && p.daysOfCover !== null);
  const other = products.filter((p) => !counted.includes(p));
  const parts: string[] = [];
  if (counted.length > 0) {
    const shown = counted.slice(0, MAX_NAMED).map((p, i) => (i === 0 ? coverWords(p) : `${daysWord(p.daysOfCover!).replace(/ days?$/, "")} of ${p.title}`));
    const more = counted.length - shown.length;
    parts.push(`Today: ${shown.join(", ")}${more > 0 ? ` and ${more} more` : ""}`);
  }
  for (const p of other.slice(0, MAX_NAMED)) parts.push(coverWords(p));
  if (other.length > MAX_NAMED) parts.push(`${other.length - MAX_NAMED} more with no figure`);
  if ((cover?.missing.length ?? 0) > 0) parts.push(`${cover!.missing.length} chosen ${cover!.missing.length === 1 ? "product is" : "products are"} no longer in your catalog`);
  return `${parts.join(". ")}.`;
}

/** What the landing page's stock line says: true only when every product is counted and in stock; names the first one that is out of stock; null when nothing can be said. */
export function landingStock(cover: PlanCoverAnswer | undefined): { state: "ok" | "out" | "unknown"; text: string } | null {
  const products = cover?.products ?? [];
  if (products.length === 0) return null;
  const out = products.find((p) => p.stockKnown && !p.inStock);
  if (out) return { state: "out", text: `${out.title} is out of stock` };
  if (products.every((p) => p.stockKnown) && (cover?.missing.length ?? 0) === 0) return { state: "ok", text: "In stock" };
  return { state: "unknown", text: "Stock is not counted for every product" };
}

export interface LimitWords {
  /** "Aim for ₹450 an order." */
  aim: string | null;
  /** "The most you can pay is ₹612: that is what you keep on an average order of ₹2,180 after what the products cost. Above that, an order loses money." */
  most: string;
}

/**
 * The goal card's limit. The aim is the api's (75% of the limit, rounded down) and is said only when it came; the most is the limit itself. The average order and the cost are the same orders
 * the limit was worked from. Delivery and payment fees are not read, so they are not claimed. Null when there is no limit (the page then says why instead).
 */
export function limitWords(guard: ProfitGuardAnswer | undefined, money: (n: number) => string): LimitWords | null {
  if (!guard || guard.limitPerOrder == null) return null;
  const avg = guard.basis?.averageOrder;
  const keep = avg != null && avg > 0 ? ` on an average order of ${money(avg)}` : "";
  return {
    aim: guard.aimPerOrder != null && guard.aimPerOrder > 0 ? `Aim for ${money(guard.aimPerOrder)} an order.` : null,
    most: `The most you can pay is ${money(guard.limitPerOrder)}: that is what you keep${keep} after what the products cost. Above that, an order loses money.`,
  };
}
