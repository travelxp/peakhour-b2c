import type { FetchIssue, TrustedSource } from "../types";

import { formatInBusinessZone } from "@/lib/zoned-format";
/** Short, plain-English "since" label: "since 12 May" (same year) or "since 12 May 2025". */
export function sinceLabel(iso: string | undefined, now: Date = new Date()): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  // ★IN THE BUSINESS'S ZONE (never UTC as a guess): the same year as now says "12 May", another year adds it; with no zone known there is no label
  const year = (x: Date) => formatInBusinessZone(x, "en", { year: "numeric" });
  const text = formatInBusinessZone(d, "en-GB", year(d) === year(now) ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" });
  return text ? `since ${text}` : null;
}

/** The problem line for a source we cannot read: what failed, and since when. */
export function problemLine(issue: FetchIssue, now?: Date): string {
  const since = sinceLabel(issue.firstSeenAt, now);
  const msg = (typeof issue.message === "string" ? issue.message : "").replace(/[.\s]+$/, "") || "unknown error";
  return since ? `We can't read this source: ${msg} (${since})` : `We can't read this source: ${msg}`;
}

/** True when we paused the source because we could not reach it. */
export function isPausedForFetch(source: Pick<TrustedSource, "status" | "inactiveReason">): boolean {
  return source.status === "inactive" && source.inactiveReason === "fetch_failing";
}
