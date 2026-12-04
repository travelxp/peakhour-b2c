import { quotePrice } from "@/lib/peaks-price-label";

/** What a button says it costs: a number, 0 for free, or `{ upTo }` when the price varies. */
export type ConsolePrice = number | { upTo: number };

/**
 * "· 12 Peaks", "· free", "up to 240 Peaks". Reads the same formatter as the rate card (`lib/peaks-price-label.ts`).
 * Pass the figure from a quote or rate hook, never a literal. Returns "" when `price` is undefined (not known yet: show no number).
 */
export function priceLabel(price: ConsolePrice | undefined): string {
  if (price === undefined) return "";
  if (typeof price === "object") return `up to ${quotePrice({ free: false, peaks: price.upTo }).label} Peaks`;
  const q = quotePrice({ free: price === 0, peaks: price });
  return q.free ? "· free" : `· ${q.label} Peaks`;
}
