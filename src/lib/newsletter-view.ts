import { fmtNum } from "./number-format";
/**
 * Pure rules for the Newsletter page (Content > Newsletter): the plain words and groups the Issues list and the issue page show. Tested in `newsletter-view.test.ts`.
 */

/** The four groups on the Issues list. They follow how long an issue stays useful, so "Good to reuse" is the same number as on Overview. */
export type IssueBucket = "reuse" | "could" | "notfit" | "unread";

export const BUCKET_LABEL: Record<IssueBucket, string> = {
  reuse: "Good to reuse",
  could: "Could work",
  notfit: "Not a fit",
  unread: "Not read",
};

/**
 * An issue that has not been read is "Not read": no tags, or its status is still "ingested" (choosing a Kind before the issue is read saves a placeholder tag row, which is not a reading).
 * Stays useful: all year is good to reuse, about a month could work, a day or a week is not a fit. An unknown value is never guessed: it reads as not read.
 */
export function bucketOf(row: { status?: string; tags?: { shelfLife?: string } | null }): IssueBucket {
  if (row.status === "ingested") return "unread";
  switch (row.tags?.shelfLife) {
    case "evergreen":
      return "reuse";
    case "1month":
      return "could";
    case "24h":
    case "1week":
      return "notfit";
    default:
      return "unread";
  }
}

export function bucketCounts(rows: ReadonlyArray<{ status?: string; tags?: { shelfLife?: string } | null }>): Record<IssueBucket | "all", number> {
  const c = { all: rows.length, reuse: 0, could: 0, notfit: 0, unread: 0 };
  for (const r of rows) c[bucketOf(r)]++;
  return c;
}

/** "Stays useful" in plain words. */
export const STAYS_USEFUL: Record<string, string> = {
  evergreen: "All year",
  "1month": "A few weeks",
  "1week": "A few days",
  "24h": "A few days",
};

export const KIND_LABEL: Record<string, string> = {
  newsletter: "Newsletter",
  article: "Article",
  advertorial: "Paid article",
  pr: "Press release",
};

/** The reason an issue cannot be read, in the page's words. The api's own sentence is shown when the code is not one we know. */
export function cannotReadReason(code: string | undefined, message?: string): string {
  if (code === "image_only") return "Can't be read: this issue is one picture with no words in it.";
  if (code === "content_too_short") return "Can't be read: there are not enough words in this issue.";
  return message ? `Can't be read: ${message}` : "Can't be read.";
}

/** One share as a percentage, whole number, for the bars on the issue page. */
export function percent(n: number): string {
  return `${Math.round(Math.min(1, Math.max(0, n)) * 100)}%`;
}

/** "48%" from a 0..1 rate; null stays null (not measured is never 0). */
export function openRateText(rate: number | null): string | null {
  return rate === null ? null : `${Math.round(rate * 100)}%`;
}

/** Readers with a thousands separator ("2,140"). */
export function countText(n: number): string {
  return fmtNum(n);
}

/**
 * Peaks as a person sees them: rounded UP to the nearest 5 (the rule everywhere). The ONE helper for a per-issue read price, a read total and a quoted writing price,
 * so a price on a button, in its confirm and on a row is the same number. The rate card's rows are whole multiples of 5 today, so this never changes a charge; it only guards an odd row.
 */
export function shownPeaks(n: number): number {
  return n <= 0 ? 0 : Math.ceil(n / 5) * 5;
}

/** What it costs to read N issues: the rate-card price per issue times N, shown to the nearest 5. null when there is no price (then nothing is offered). */
export function readTotal(n: number, each: number | null): number | null {
  return each === null ? null : shownPeaks(n * each);
}

/**
 * An issue still "ingested" has not been read. Choosing its Kind first writes a placeholder tag row (confidence 0, "unclassified"), which is not a reading:
 * the row keeps only the Kind choice, so no rating, tags or channel fit show for it. Any other row is returned as it is.
 */
export function unreadView<T extends { status?: string; tags?: { contentFormat?: string; userOverriddenFormat?: boolean } | null; repurposeFit?: unknown }>(d: T): T {
  if (d.status !== "ingested" || !d.tags) return d;
  return { ...d, repurposeFit: undefined, tags: { contentFormat: d.tags.contentFormat, userOverriddenFormat: d.tags.userOverriddenFormat } };
}
