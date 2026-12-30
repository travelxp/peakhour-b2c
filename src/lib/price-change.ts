/**
 * A change to what the business pays for its plan (owner-approved screens, 2026-12-30: "What the merchant sees" and "If they don't approve").
 * ★EVERY WORD, AMOUNT AND DATE IS THE API'S. Nothing here works a price or a day out; it only says which of the api's answers are shown.
 */

/** GET /v1/billing/price-change. */
export interface MerchantPriceChange {
  id: string;
  productKey: string;
  planKey: string;
  planName: string;
  change: "rise" | "lower" | "same" | "features_removed";
  state: "planned" | "told" | "needs_approval" | "approved" | "waiting";
  currency: string;
  interval: "month" | "quarter" | "year";
  fromAmount: number;
  toAmount: number;
  effectiveAt: string;
  timeZone: string;
  newFeatures: string[];
  removedFeatures: string[];
  /** The monthly Peaks today and from `effectiveAt`, when the change cuts them; both null otherwise. */
  fromPeaks?: number | null;
  toPeaks?: number | null;
  needsApproval: boolean;
  canApproveNow: boolean;
  approveFrom: string | null;
  rail: string;
  headline: string;
  today: string;
  /** What changes in the plan, one sentence to a line; "" when nothing. Absent from an older api. */
  changesText?: string;
  approvalText: string;
  buttonLabel: string;
  seen: boolean;
}

/** The small lines under "You pay ... today". An api without `changesText` gets the drawn "New in your plan" line only; never both. */
export function changeLines(c: Pick<MerchantPriceChange, "changesText" | "newFeatures">): string[] {
  if (typeof c.changesText === "string") return c.changesText.split("\n").filter((l) => l.trim() !== "");
  return c.newFeatures.length > 0 ? [`New in your plan: ${c.newFeatures.join(", ")}.`] : [];
}

/** The monthly Peaks old and new, or null when they do not change. */
export function peaksChange(c: Pick<MerchantPriceChange, "fromPeaks" | "toPeaks">): { from: number; to: number } | null {
  return typeof c.fromPeaks === "number" && typeof c.toPeaks === "number" ? { from: c.fromPeaks, to: c.toPeaks } : null;
}

/**
 * Whether cancelling is how this change is avoided: something is taken away and there is no approval to withhold (the api's words say the same).
 * A higher price that needs approval is avoided by not approving; an approved one was agreed to.
 */
export function cancelAvoids(c: Pick<MerchantPriceChange, "needsApproval" | "state" | "removedFeatures" | "fromPeaks" | "toPeaks">): boolean {
  return !c.needsApproval && c.state !== "approved" && (c.removedFeatures.length > 0 || peaksChange(c) !== null);
}

export const EVERY_INTERVAL: Record<MerchantPriceChange["interval"], string> = { month: "a month", quarter: "a quarter", year: "a year" };
