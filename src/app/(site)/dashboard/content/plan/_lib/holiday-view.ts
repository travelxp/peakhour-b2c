import { holidayKey } from "@/lib/plan-ideas";

/** Content > Plan > Holidays and events: what the page shows, worked out from the saved list. No network here, so every rule is tested on its own. */

export type SeasonalEventStatus = "confirmed" | "tentative" | "postponed" | "cancelled";

export interface SeasonalEvent {
  name: string;
  /** 1..12 */
  month: number;
  relevance?: string;
  /** Year (YYYY) to ISO date (YYYY-MM-DD). */
  dates?: Record<string, string>;
  /** Absent === confirmed on read. */
  status?: SeasonalEventStatus;
  /** Carried through a save untouched (see ../holidays/seasonal-event-wire.ts). */
  type?: "public_holiday" | "festival" | "commercial";
  region?: string;
  closureLikely?: boolean;
  source?: string;
  /** The last day an order can still ship for this date (YYYY-MM-DD), typed by the owner. */
  shipBy?: string;
}

export const MONTH_SHORT = ["", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
export const MONTH_LONG = ["", "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] as const;
const DAY = 86_400_000;
/** How far ahead "Next 60 days" looks. */
export const NEXT_DAYS = 60;
/** "Later" shows this many rows until Show all is pressed. */
export const LATER_SHOWN = 5;

const parseIso = (iso: string | undefined): number | null => {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const t = Date.parse(`${iso}T00:00:00Z`);
  return Number.isNaN(t) ? null : t;
};

export interface HolidayWhen {
  /** The day this date next falls on (UTC midnight), or null when only the month is known and the month is out of range. */
  targetMs: number | null;
  /** True when the day itself is known (a saved date), false when only the month is. */
  exact: boolean;
  /** This year's date has passed (an exact one), or the whole month has. It drives the closed "Past" section. */
  passedThisYear: boolean;
  /** This year's date was saved and has passed, and next year's is not saved: the next one is only a guess from the month. */
  needsNextYearDate: boolean;
  /** The year the next date falls in (for "Add the 2027 date"). */
  nextYear: number;
  /** The date that already passed (UTC ms), for "Passed on 20 Oct". */
  passedMs: number | null;
}

/**
 * When a date next falls. A saved date for this year that is today or later wins; then a saved date for next year; then the month alone (this month if
 * it has not ended, else next year's). A saved date for this year that has passed means this year's already happened, whatever the month says.
 */
export function holidayWhen(e: SeasonalEvent, now: Date = new Date()): HolidayWhen {
  const todayMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const year = now.getUTCFullYear();
  const cur = parseIso(e.dates?.[String(year)]);
  if (cur !== null && cur >= todayMs) return { targetMs: cur, exact: true, passedThisYear: false, needsNextYearDate: false, nextYear: year, passedMs: null };
  const next = parseIso(e.dates?.[String(year + 1)]);
  if (next !== null) return { targetMs: next, exact: true, passedThisYear: cur !== null, needsNextYearDate: false, nextYear: year + 1, passedMs: cur };
  if (e.month < 1 || e.month > 12) return { targetMs: null, exact: false, passedThisYear: false, needsNextYearDate: false, nextYear: year, passedMs: null };
  const monthEnded = Date.UTC(year, e.month, 1) <= todayMs;
  const passedThisYear = cur !== null || monthEnded;
  const targetMs = passedThisYear ? Date.UTC(year + 1, e.month - 1, 1) : Math.max(Date.UTC(year, e.month - 1, 1), todayMs);
  return { targetMs, exact: false, passedThisYear, needsNextYearDate: cur !== null, nextYear: passedThisYear ? year + 1 : year, passedMs: cur };
}

const fmt = (ms: number, o: Intl.DateTimeFormatOptions) => new Date(ms).toLocaleDateString("en-GB", { ...o, timeZone: "UTC" });
/** "Wed 14 Jan" */
export const dayLabel = (ms: number): string => fmt(ms, { weekday: "short", day: "numeric", month: "short" });
/** "Wednesday" */
export const weekdayLong = (ms: number): string => fmt(ms, { weekday: "long" });
/** "20 Oct" */
export const shortDate = (ms: number): string => fmt(ms, { day: "numeric", month: "short" });

/** A date that is postponed or cancelled is kept but never drives ideas, so it lives in the closed section. */
export const isClosedStatus = (s: SeasonalEventStatus | undefined): boolean => s === "postponed" || s === "cancelled";

export interface HolidayItem {
  event: SeasonalEvent;
  /** Position in the saved list: an edit or remove splices by it. */
  index: number;
  key: string;
  when: HolidayWhen;
  /** Whole days from today to the next date, or null when unknown. */
  daysAway: number | null;
}

export interface HolidayGroups {
  next: HolidayItem[];
  later: HolidayItem[];
  /** Past, postponed and cancelled, in that one closed section. */
  closed: HolidayItem[];
}

const byTarget = (a: HolidayItem, b: HolidayItem) => (a.when.targetMs ?? Infinity) - (b.when.targetMs ?? Infinity) || a.index - b.index;

export function groupHolidays(events: readonly SeasonalEvent[], now: Date = new Date()): HolidayGroups {
  const todayMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const items: HolidayItem[] = events.map((event, index) => {
    const when = holidayWhen(event, now);
    return { event, index, key: holidayKey(event), when, daysAway: when.targetMs === null ? null : Math.round((when.targetMs - todayMs) / DAY) };
  });
  // A date goes to the closed section when it is postponed or cancelled, or when this year's saved date has passed and next year's is not saved (needsNextYearDate: the owner has
  // something to do). Everything else is live and sits by the date it next falls on: a month-only item whose month has passed lands on next year's month (New Year in December is
  // soon, not past), and a passed date with a saved date still to come keeps `passedMs` only for the "Passed on" note.
  const closed = items.filter((i) => isClosedStatus(i.event.status) || i.when.needsNextYearDate);
  const live = items.filter((i) => !closed.includes(i));
  return {
    next: live.filter((i) => i.daysAway !== null && i.daysAway <= NEXT_DAYS).sort(byTarget),
    later: live.filter((i) => i.daysAway === null || i.daysAway > NEXT_DAYS).sort(byTarget),
    closed: closed.sort((a, b) => (b.when.passedMs ?? b.when.targetMs ?? 0) - (a.when.passedMs ?? a.when.targetMs ?? 0) || a.index - b.index),
  };
}

/** What the "Make ideas for it?" question says for each status. */
export const IDEAS_CHOICES: { value: SeasonalEventStatus; label: string }[] = [
  { value: "confirmed", label: "Yes, the date is sure" },
  { value: "tentative", label: "Not yet, the date may change" },
  { value: "postponed", label: "No, it is postponed" },
  { value: "cancelled", label: "No, it is cancelled" },
];

export const statusWord = (s: SeasonalEventStatus | undefined): string | null => (s === "tentative" ? "Date not sure" : s === "postponed" ? "Postponed" : s === "cancelled" ? "Cancelled" : null);

export interface DateRow {
  rowId: string;
  year: string;
  date: string;
}

/** The first year that appears more than once among the rows, or null. Two rows for one year would drop one without a word on save. */
export function duplicateYear(rows: readonly DateRow[]): string | null {
  const seen = new Set<string>();
  for (const r of rows) {
    if (!/^\d{4}$/.test(r.year)) continue;
    if (seen.has(r.year)) return r.year;
    seen.add(r.year);
  }
  return null;
}

/** The dates map to save: only rows with a real year and a real date; later rows never overwrite earlier ones (a duplicate blocks the save before this runs). */
export function datesFromRows(rows: readonly DateRow[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const r of rows) if (/^\d{4}$/.test(r.year) && parseIso(r.date) !== null) out[r.year] = r.date;
  return out;
}

/** The next year to offer for "Add another year": one after the latest saved year, else this year. */
export function nextYearToAdd(rows: readonly DateRow[], now: Date = new Date()): string {
  let max = 0;
  for (const r of rows) if (/^\d{4}$/.test(r.year)) max = Math.max(max, Number(r.year));
  const y = max > 0 ? max + 1 : now.getUTCFullYear();
  return y >= 1000 && y <= 9999 ? String(y) : "";
}

export interface CoverageBanner {
  uncovered: number;
  of: number;
  firstName: string;
  firstWhen: string;
}

/**
 * "Nothing is planned for 2 of the next 4 holidays." Looks at the next four dates still going ahead and counts those that make ideas and have none.
 * `ideasOf` answers for a key: a count, or null when the read has not answered (then there is no banner: it never claims what it does not know).
 */
export function coverageBanner(groups: HolidayGroups, ideasOf: (key: string) => number | null, makesIdeas: (i: HolidayItem) => boolean): CoverageBanner | null {
  const upcoming = [...groups.next, ...groups.later].slice(0, 4);
  if (upcoming.length === 0) return null;
  const counts = upcoming.map((i) => ideasOf(i.key));
  if (counts.some((c) => c === null)) return null;
  const gaps = upcoming.filter((i, n) => makesIdeas(i) && counts[n] === 0);
  if (gaps.length === 0) return null;
  const first = gaps[0];
  return { uncovered: gaps.length, of: upcoming.length, firstName: first.event.name, firstWhen: first.when.exact && first.when.targetMs !== null ? `on ${dayLabel(first.when.targetMs)}` : `in ${MONTH_LONG[first.event.month] ?? "the year"}` };
}

/** "orders must ship by 18 Dec" for a saved last-ship date that is still to come; nothing for no date, a bad one, or one that has passed (it was for an earlier occurrence). */
export function shipByNote(e: Pick<SeasonalEvent, "shipBy">, now: Date = new Date()): string | null {
  const ms = parseIso(e.shipBy);
  if (ms === null || ms < Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())) return null;
  return `orders must ship by ${shortDate(ms)}`;
}

/** Two list entries are the same when every field is (key order aside). An edit, remove or "The date is sure" is applied only to the entry that was opened, found by its position and checked with this. */
export function sameEvent(a: SeasonalEvent | undefined | null, b: SeasonalEvent | undefined | null): boolean {
  if (!a || !b) return false;
  const norm = (v: unknown): unknown => (Array.isArray(v) ? v.map(norm) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined).sort(([p], [q]) => p.localeCompare(q)).map(([k, x]) => [k, norm(x)])) : v);
  return JSON.stringify(norm(a)) === JSON.stringify(norm(b));
}

/** The same date twice: the same name (any case), month and region. Two of them would share one set of ideas. */
export const sameDateIdentity = (a: SeasonalEvent, b: SeasonalEvent): boolean => a.name.trim().toLowerCase() === b.name.trim().toLowerCase() && a.month === b.month && (a.region ?? "") === (b.region ?? "");
