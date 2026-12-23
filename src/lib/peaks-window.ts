import { resolveWindow, type ConsoleWindow, type ParamReader } from "@/components/console/window";
import { dayInZone } from "@/lib/orders-window";
import { fmtNum } from "@/lib/number-format";

/**
 * The Peaks page's window (prototype, Account > Peaks): the shared picker's choice read in the BUSINESS's zone, the api's answer
 * (`GET /v1/dashboard/credits/window`), and the words the tiles use. Free of React so each rule is tested on its own.
 */

export interface PeaksWindowDay {
  date: string;
  peaks: number;
}
export interface PeaksWindowBlock {
  from: string;
  to: string;
  days: PeaksWindowDay[];
  total: number;
  byPillar: Array<{ pillar: string | null; peaks: number }>;
}
export interface PeaksWindowData {
  timeZone: string;
  current: PeaksWindowBlock;
  prior: PeaksWindowBlock | null;
  /** The local day the record starts (never before `retentionFrom`); null when the org has no charge. */
  historyFrom: string | null;
  /** Why there is no `prior` when compare was asked: its window would reach before the kept history. */
  priorUnavailable?: "history" | null;
  /** The oldest charge sits at the edge of what is kept, so the real start may be earlier. */
  historyClipped?: boolean;
  /** How many days the api keeps, the oldest day a window may start on, and the longest window: the picker limits itself from these, never from numbers of its own. */
  retentionDays?: number;
  retentionFrom?: string;
  maxWindowDays?: number;
}

const DAY = 86_400_000;

/** The picker's window with "today" on the business's calendar: at 02:00 in Kolkata the UTC day is still yesterday, and the window must end today. */
export function peaksWindowOf(params: ParamReader, now: Date, zone: string | null | undefined): ConsoleWindow {
  const local = dayInZone(now, zone);
  // noon on the zone's date: resolveWindow reads the UTC date of what it is given
  return resolveWindow(params, new Date(`${local}T12:00:00.000Z`), "console");
}

const fmt = (n: number) => fmtNum(n);
/** The nearest 5, whole: how Peaks are shown for a figure that is a rate or a projection. */
export const nearestFive = (n: number): number => Math.max(0, Math.round(n / 5) * 5);

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const parts = (d: string): { y: number; m: number; day: number } => ({ y: Number(d.slice(0, 4)), m: Number(d.slice(5, 7)), day: Number(d.slice(8, 10)) });

/** "3–30 Nov", "28 Oct–30 Nov", "30 Nov" for one day. */
export function rangeLabel(from: string, to: string): string {
  const a = parts(from);
  const b = parts(to);
  if (from === to) return `${b.day} ${MONTHS[b.m - 1]}`;
  if (a.y === b.y && a.m === b.m) return `${a.day}–${b.day} ${MONTHS[b.m - 1]}`;
  return `${a.day} ${MONTHS[a.m - 1]}–${b.day} ${MONTHS[b.m - 1]}`;
}

/** "1 Jan": an instant as the business's calendar date. */
export function dateLabel(iso: string, zone: string | null | undefined): string {
  const p = parts(dayInZone(new Date(iso), zone));
  return `${p.day} ${MONTHS[p.m - 1]}`;
}

/** How much use changed against the window before, or null when there is nothing honest to say (no compare, no record that far back, or a prior of 0). */
export function useDelta(data: PeaksWindowData | undefined): { value: string; up: boolean } | null {
  const prior = data?.prior;
  if (!data || !prior) return null;
  if (!priorHasRecord(data)) return null;
  if (!(prior.total > 0)) return null;
  const change = Math.round(((data.current.total - prior.total) / prior.total) * 100);
  if (change === 0) return { value: "no change", up: true };
  return { value: `${change > 0 ? "up" : "down"} ${Math.abs(change)}%`, up: change > 0 };
}

/** The window before starts on or after the first day this org has a record: earlier than that there is nothing to compare, and a smaller number would be a false drop. */
export function priorHasRecord(data: PeaksWindowData): boolean {
  if (!data.prior) return false;
  return data.historyFrom === null ? true : data.historyFrom <= data.prior.from;
}

/** "28 days" or "7 days" for a preset; "these 12 days" for a custom range. */
export const basedOn = (w: Pick<ConsoleWindow, "window" | "days">): string => (w.window === "custom" ? `these ${w.days} days` : `the last ${w.days} days`);

export interface Pace {
  value: string;
  line: string;
}

/**
 * "At this pace": this window's daily rate over a 30-day month, and whether what is left lasts until the Peaks reset. `remaining` is what may still be spent.
 * Null when there is no window to read from.
 */
export function windowPace(opts: { total: number; days: number; remaining: number; resetAt?: string; now: number; basedOn: string; resetLabel?: string }): Pace | null {
  const { total, days, remaining, resetAt, now } = opts;
  if (days < 1) return null;
  const perDay = total / days;
  const perMonth = nearestFive(perDay * 30);
  const line = total > 0 ? `about ${fmt(perMonth)} a month, based on ${opts.basedOn}` : `no Peaks used in ${opts.basedOn}`;
  if (!(perDay > 0)) return { value: "Lasts the month", line };
  const end = resetAt ? new Date(resetAt).getTime() : NaN;
  if (!Number.isFinite(end)) return { value: "Lasts the month", line };
  const daysLeft = Math.max(0, (end - now) / DAY);
  if (remaining >= perDay * daysLeft) return { value: "Lasts the month", line };
  const out = Math.max(0, Math.floor(remaining / perDay));
  return { value: `Runs out in about ${out} ${out === 1 ? "day" : "days"}`, line: `${line}${opts.resetLabel ? `. They reset on ${opts.resetLabel}` : ""}` };
}

export interface ChartPoint {
  date: string;
  value: number;
  prior?: number;
}

/** A window of up to this many days is drawn by day; a longer one by week (a 7-day window as one weekly bar says nothing). */
export const DAILY_UP_TO_DAYS = 14;

/** Daily Peaks into the chart's points: by day for a short window, by 7-day bucket (dated by its first day) for a longer one. The prior window lines up by position. */
export function chartPoints(data: PeaksWindowData): { by: "day" | "week"; points: ChartPoint[] } {
  const cur = data.current.days;
  const pri = data.prior && priorHasRecord(data) ? data.prior.days : null;
  const by = cur.length <= DAILY_UP_TO_DAYS ? "day" : "week";
  const size = by === "day" ? 1 : 7;
  const bucket = (days: PeaksWindowDay[]): ChartPoint[] => {
    const out: ChartPoint[] = [];
    for (let i = 0; i < days.length; i += size) {
      const slice = days.slice(i, i + size);
      out.push({ date: slice[0]!.date, value: slice.reduce((s, d) => s + d.peaks, 0) });
    }
    return out;
  };
  const points = bucket(cur);
  if (!pri) return { by, points };
  const prior = bucket(pri);
  return { by, points: points.map((p, i) => (prior[i] ? { ...p, prior: prior[i]!.value } : p)) };
}
