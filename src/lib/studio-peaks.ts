import { formatNumber } from "@/lib/pricing";

/**
 * A price in Peaks as a person reads it: rounded to the nearest 5 (owner rule). The charge itself stays the exact rate-card number server-side; only the label is rounded.
 * A balance or a monthly total is not a price and keeps its exact figure (`formatPeaks`).
 */
export function shownPeaks(peaks: number): string {
  return formatNumber(peaks <= 0 ? 0 : Math.max(5, Math.round(peaks / 5) * 5));
}
