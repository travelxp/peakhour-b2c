/**
 * Wall clocks in a NAMED zone, independent of the browser's zone (the team zone rule: every time the team sees or types is in the business's zone).
 * A wall time travels as `YYYY-MM-DDTHH:mm` (what a datetime-local input holds); the instant it names is worked out here, never by `new Date(local)`
 * (which reads it in the browser's zone). PURE.
 */

const WALL = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)$/;
const DAY_MS = 86_400_000;
const pad = (n: number) => String(n).padStart(2, "0");

const formatters = new Map<string, Intl.DateTimeFormat>();
function fmt(zone: string): Intl.DateTimeFormat {
  let f = formatters.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
    formatters.set(zone, f);
  }
  return f;
}

interface Wall {
  y: number;
  mo: number;
  d: number;
  h: number;
  mi: number;
  s: number;
}

/** The wall clock of an instant in a zone. */
export function wallOf(ms: number, zone: string): Wall {
  const p: Record<string, number> = {};
  for (const part of fmt(zone).formatToParts(new Date(ms))) if (part.type !== "literal") p[part.type] = Number(part.value);
  return { y: p.year!, mo: p.month!, d: p.day!, h: p.hour! % 24, mi: p.minute!, s: p.second! };
}

const asUtc = (w: Wall): number => Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi, w.s);

/** The zone's offset from UTC at an instant, in ms. */
const offsetAt = (ms: number, zone: string): number => asUtc(wallOf(ms, zone)) - Math.floor(ms / 1000) * 1000;

/**
 * The instant (ms) a wall clock names in a zone. Two readings are tried (the offset a day before and a day after); one that reads back as the same wall clock is the answer.
 * A time that happens twice (the clocks go back) is the earlier one. A time that does not exist (the clocks go forward) lands one hour on, just after the gap, in every zone
 * (02:30 on that night in New York is 03:30, in London 01:30 is 02:30): the same rule west and east of UTC.
 */
export function instantOfWall(y: number, mo: number, d: number, h: number, mi: number, zone: string): number {
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const candidates = [...new Set([guess - offsetAt(guess - DAY_MS, zone), guess - offsetAt(guess + DAY_MS, zone)])].sort((a, b) => a - b);
  const matches = candidates.filter((t) => {
    const w = wallOf(t, zone);
    return w.y === y && w.mo === mo && w.d === d && w.h === h && w.mi === mi;
  });
  if (matches.length > 0) return matches[0]!;
  return candidates[candidates.length - 1]!;
}

/** `YYYY-MM-DDTHH:mm` of an instant on the zone's clock. */
export function toWallInput(d: Date, zone: string): string {
  const w = wallOf(d.getTime(), zone);
  return `${w.y}-${pad(w.mo)}-${pad(w.d)}T${pad(w.h)}:${pad(w.mi)}`;
}

/** The instant a `YYYY-MM-DDTHH:mm` wall time names in the zone, as an ISO string, or null when it is not a real date and time. */
export function wallToInstant(local: string, zone: string): string | null {
  const m = WALL.exec(local);
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number) as [number, number, number, number, number];
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  const check = new Date(Date.UTC(y, mo - 1, d));
  if (check.getUTCMonth() !== mo - 1) return null;
  return new Date(instantOfWall(y, mo, d, h, mi, zone)).toISOString();
}

/** A wall time with no zone at all, shown as written in the app's locale ("Sat, Dec 19, 9:00 AM" in English). Does not depend on the browser's zone. */
export function formatWall(local: string, opts: Intl.DateTimeFormatOptions, locale?: string): string | null {
  const m = WALL.exec(local);
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number) as [number, number, number, number, number];
  return new Intl.DateTimeFormat(locale, { ...opts, timeZone: "UTC" }).format(new Date(Date.UTC(y, mo - 1, d, h, mi)));
}

/** "8 am", "1:30 pm". */
export function clock12(h: number, mi: number): string {
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}${mi === 0 ? "" : `:${pad(mi)}`} ${h < 12 ? "am" : "pm"}`;
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

/**
 * A weekly slot (`dayOfWeek` 0 = Sunday, `hour`) on the zone `from`, as the same moment on the zone `to` (the next occurrence after `now`): its weekday, hour and minute there. PURE.
 * ★THE ONE CONVERSION for a best time the api worked out on the business's clock: the line that names it and the time Create offers both come through here, so they cannot disagree.
 */
export function convertSlot(slot: { dayOfWeek: number; hour: number }, from: string, to: string, now: Date): { dayOfWeek: number; hour: number; minute: number } {
  const today = wallOf(now.getTime(), from);
  for (let i = 0; i <= 7; i++) {
    const day = new Date(Date.UTC(today.y, today.mo - 1, today.d + i));
    if (day.getUTCDay() !== slot.dayOfWeek) continue;
    const at = instantOfWall(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), slot.hour, 0, from);
    if (at <= now.getTime()) continue;
    const w = wallOf(at, to);
    return { dayOfWeek: new Date(Date.UTC(w.y, w.mo - 1, w.d)).getUTCDay(), hour: w.h, minute: w.mi };
  }
  return { dayOfWeek: slot.dayOfWeek, hour: slot.hour, minute: 0 };
}

/** A weekly slot on one zone's clock, shown on another's: "Tue 7 pm". */
export function slotInZone(slot: { dayOfWeek: number; hour: number }, from: string, to: string, now: Date): string {
  const c = convertSlot(slot, from, to, now);
  return `${DAYS[c.dayOfWeek]} ${clock12(c.hour, c.minute)}`;
}

/** A time of day in one zone (today's date there), shown on another zone's clock. */
export function timeOfDayInZone(t: { hour: number; minute: number }, from: string, to: string, now: Date): string {
  const today = wallOf(now.getTime(), from);
  const at = instantOfWall(today.y, today.mo, today.d, t.hour, t.minute, from);
  const w = wallOf(at, to);
  return clock12(w.h, w.mi);
}
