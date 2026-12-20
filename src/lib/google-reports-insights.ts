import type { GoogleKeywordReportRow } from "@/lib/api/google-ads";
import { formatGoogleConversions, formatGoogleMicros, type GoogleReportColumn } from "@/lib/google-reports-view";

/**
 * "What stands out" on Growth › Campaigns › Reports: at most two plain sentences, worked out from the keyword rows
 * ON SCREEN (the design's rule: no new api, nothing the merchant cannot check against the table below them).
 *
 * ★WORKED FROM THE ROWS SHOWN, SO IT SAYS SO. A truncated table is the costliest rows only, so a total here is the total of those rows.
 * ★GOOGLE'S RESULTS, NEVER THE STORE'S: "brought no results" means Google counted none, and the card is headed "Google only".
 * ★NOTHING STANDS OUT IS NO CARD: fewer than two keywords, or nothing wasted and no clear leader, returns [].
 */
export interface Standout {
  key: "waste" | "leader";
  icon: "₹" | "↑";
  title: string;
  detail: string;
}

const WASTE_MIN_SHARE = 0.05;

const quoted = (names: string[]): string => (names.length <= 1 ? `“${names[0]}”` : `${names
  .slice(0, -1)
  .map((n) => `“${n}”`)
  .join(", ")} and “${names[names.length - 1]}”`);

const pct = (part: number, whole: number): string => `${Math.round((part / whole) * 100)}%`;

export function keywordStandouts(rows: ReadonlyArray<GoogleKeywordReportRow>, currency: string | undefined): Standout[] {
  const usable = rows.filter((r) => typeof r.text === "string" && r.text.length > 0);
  if (usable.length < 2) return [];
  const totalCost = usable.reduce((t, r) => t + (r.costMicros || 0), 0);
  const totalResults = usable.reduce((t, r) => t + (r.conversions || 0), 0);
  const out: Standout[] = [];

  const wasted = usable.filter((r) => r.costMicros > 0 && !(r.conversions > 0));
  const wastedCost = wasted.reduce((t, r) => t + r.costMicros, 0);
  // A keyword that cost something and got Google no result, and is a real slice of the spend: one stray click is not news.
  if (wasted.length > 0 && totalCost > 0 && totalResults > 0 && wastedCost / totalCost >= WASTE_MIN_SHARE) {
    const names = [...wasted].sort((a, b) => b.costMicros - a.costMicros).slice(0, 3).map((r) => r.text!);
    out.push({
      key: "waste",
      icon: "₹",
      title: `${formatGoogleMicros(wastedCost, currency)} went on ${wasted.length === 1 ? "one keyword" : `${wasted.length} keywords`} that brought no results`,
      detail: `${quoted(names)}${wasted.length > names.length ? ` and ${wasted.length - names.length} more` : ""}, ${pct(wastedCost, totalCost)} of the spend shown here`,
    });
  }

  const earners = usable.filter((r) => r.conversions > 0);
  const leader = [...earners].sort((a, b) => b.conversions - a.conversions || a.costMicros - b.costMicros)[0];
  if (leader && totalResults > 0 && leader.conversions / totalResults >= 0.25 && earners.length >= 2) {
    const perResult = (r: GoogleKeywordReportRow) => r.costMicros / r.conversions;
    const cheapest = earners.every((r) => r === leader || perResult(leader) <= perResult(r));
    out.push({
      key: "leader",
      icon: "↑",
      title: `“${leader.text}” brought ${formatGoogleConversions(leader.conversions)} of ${formatGoogleConversions(totalResults)} results`,
      detail: `${formatGoogleMicros(Math.round(perResult(leader)), currency)} for each${cheapest ? ", the cheapest keyword you have" : ""}`,
    });
  }
  return out;
}

/** A spreadsheet reads a leading = + - @ as a formula, and a search term is text a stranger typed. */
export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** The table on screen as CSV: the same headings and the same words as the cells, so the file and the page agree. */
export function reportCsv<R>(columns: ReadonlyArray<GoogleReportColumn<R>>, rows: ReadonlyArray<R>, currency: string | undefined): string {
  const lines = [columns.map((c) => csvCell(c.header)).join(",")];
  for (const r of rows) lines.push(columns.map((c) => csvCell(c.cell(r, currency))).join(","));
  return `${lines.join("\r\n")}\r\n`;
}
