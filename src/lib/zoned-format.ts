import { knownTeamTimeZone } from "@/lib/team-time-zone";

/**
 * ★THE ONE WAY A PLAIN FUNCTION OR A SMALL COMPONENT FORMATS A MOMENT FOR A MERCHANT (owner 2026-12-23: never the browser's zone, never UTC as a guess, never India by default):
 * in the BUSINESS's zone, which the dashboard layout holds for the whole page area (`BusinessZoneProvider`), and with NO zone known (loading, unset, unreadable) it answers "" so the caller shows
 * nothing dated (the dashboard banner / prompt says why). `locale` only picks the words and order, never the clock. A caller that has its own zone (a schedule's) passes it as `zone`.
 * Screens that already hold `useLocale()` use its `formatDate` / `formatDateTime` instead; the guard test (`locale-callers.test.ts`) fails a raw `toLocale*String` or `Intl.DateTimeFormat` with no `timeZone`.
 */
export type MomentInput = string | number | Date | null | undefined;

export function formatInBusinessZone(value: MomentInput, locale: string | string[] | undefined, options: Intl.DateTimeFormatOptions, zone: string | null | undefined = knownTeamTimeZone()): string {
  if (value === null || value === undefined || value === "" || !zone) return "";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  try {
    return new Intl.DateTimeFormat(locale, { ...options, timeZone: zone }).format(d);
  } catch {
    return "";
  }
}

/** The staff zone (the team, in the CMS, which has no business): India time, by the owner's rule, for CMS screens only. */
export const STAFF_ZONE = "Asia/Kolkata";

/** The common shapes. */
export const DATE_SHORT: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" };
export const DATE_FULL: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };
export const TIME_SHORT: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit" };
export const DATETIME_MEDIUM: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" };
