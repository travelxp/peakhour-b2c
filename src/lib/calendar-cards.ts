import type { ScheduledItemDto } from "@/lib/scheduler/types";

/**
 * Pure maths behind the Calendar's "This week" and "Gaps" cards (console redesign, lane a3). Both read the items the calendar already loaded for the
 * visible week, so they need no endpoint of their own and say nothing about days outside it.
 */

const LIVE: ReadonlySet<string> = new Set(["queued", "awaiting_retry", "ready", "in_flight"]);

export interface WeekSummary {
  /** Posts in the week that are not cancelled or skipped. */
  total: number;
  /** Distinct channels among them. */
  channels: number;
  published: number;
  /** Queued, waiting to retry, ready or being sent. */
  scheduled: number;
  failed: number;
  /** Items that need a person: a `needs_action` status or a payload that went stale. */
  needsAttention: number;
  /** The earliest scheduled time among the items that need a person, ISO. */
  firstNeedsAt: string | null;
}

export function weekSummary(items: readonly ScheduledItemDto[]): WeekSummary {
  const counted = items.filter((i) => i.status !== "cancelled" && i.status !== "skipped");
  const needs = counted.filter((i) => i.status === "needs_action" || i.payloadStale);
  return {
    total: counted.length,
    channels: new Set(counted.map((i) => i.channel)).size,
    published: counted.filter((i) => i.status === "published").length,
    scheduled: counted.filter((i) => LIVE.has(i.status)).length,
    failed: counted.filter((i) => i.status === "failed").length,
    needsAttention: needs.length,
    firstNeedsAt: needs.map((i) => i.scheduledAtUtc).sort()[0] ?? null,
  };
}

/** The local "YYYY-MM-DD" of an instant in a time zone. */
export function localDay(iso: string | Date, tz: string): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

export interface WeekGap {
  /** Local "YYYY-MM-DD". */
  day: string;
  /** "Sunday". */
  weekday: string;
}

/**
 * The days of the week (7 local days from `weekStartLocal`) that have no post and are not over: a past day is not a gap, it is history. `today` is the local day now.
 * Cancelled and skipped items do not fill a day.
 */
export function weekGaps(items: readonly ScheduledItemDto[], weekStartLocal: string, tz: string, today: string): WeekGap[] {
  const filled = new Set(items.filter((i) => i.status !== "cancelled" && i.status !== "skipped").map((i) => localDay(i.scheduledAtUtc, tz)));
  const out: WeekGap[] = [];
  const start = new Date(`${weekStartLocal}T12:00:00Z`);
  for (let n = 0; n < 7; n++) {
    const d = new Date(start.getTime() + n * 86_400_000);
    const day = d.toISOString().slice(0, 10);
    if (day < today || filled.has(day)) continue;
    out.push({ day, weekday: new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long" }).format(d) });
  }
  return out;
}
