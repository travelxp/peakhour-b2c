import { formatNumber } from "@/lib/pricing";

/**
 * A price in Peaks as a person reads it: rounded to the nearest 5 (owner rule). The charge itself stays the exact rate-card number server-side; only the label is rounded.
 * A balance or a monthly total is not a price and keeps its exact figure (`formatPeaks`).
 */
export function shownPeaks(peaks: number): string {
  return formatNumber(roundToFive(peaks));
}

/** The same rounding as a number, for a button that formats its own price. */
export const roundToFive = (peaks: number): number => (peaks <= 0 ? 0 : Math.max(5, Math.round(peaks / 5) * 5));

/** A ceiling or a need ("Up to N", "you need N"): rounded UP to the next 5 (at least 5), so it is never below the real figure. */
export function shownPeaksUp(peaks: number): string {
  return formatNumber(peaks <= 0 ? 0 : Math.max(5, Math.ceil(peaks / 5) * 5));
}
