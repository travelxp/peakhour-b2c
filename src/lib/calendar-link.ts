/**
 * A link to one scheduled post: `/dashboard/calendar?post=<item id>&date=<yyyy-mm-dd>`. The `date` is a day in the BUSINESS's zone (the api and the approval toast write it that way).
 * The Calendar reads it once on arrival, moves to that day's window and opens the post's drawer.
 */

/** Mid-day of the `yyyy-mm-dd` in `tz` (so the day sits inside the same week or month window), or null when the value is not a real date. `midnight(y, m, d, tz)` is the page's own local-midnight function. */
export function anchorFromDateParam(value: string | null, tz: string, midnight: (y: number, mo: number, d: number, tz: string) => Date): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? "");
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const probe = new Date(Date.UTC(y, mo - 1, d));
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== mo - 1 || probe.getUTCDate() !== d) return null;
  return new Date(midnight(y, mo, d, tz).getTime() + 12 * 60 * 60 * 1000);
}
