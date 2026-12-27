import { resolveWindow, type ParamReader } from "@/components/console/window";

/** What the Orders page asks the api for: a number of days, or a custom range of dates (both days included). */
export type OrdersWindow = { kind: "days"; days: number } | { kind: "range"; from: string; to: string; days: number };

/** The longest custom range the api reads. */
export const ORDERS_RANGE_MAX_DAYS = 365;

const DAY = 86_400_000;
const ms = (d: string) => Date.parse(`${d}T00:00:00Z`);

/** The calendar day of `now` in `zone` as YYYY-MM-DD (UTC when the zone is missing or not valid). */
export function dayInZone(now: Date, zone: string | null | undefined): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: zone || "UTC", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

/**
 * The Orders page's window from the URL, read with the shared Commerce profile of `resolveWindow` (30 days by default, `COMMERCE_WINDOW_DAYS`; presets 7d, 30d, 90d); a preset in the URL is that preset; a good custom
 * range is that range, with `to` never past today in `zone` and at most 365 days long (`from` moves up). A custom range with bad or reversed dates is the default again. Uses the Console's own `resolveWindow`
 * for the dates. ★`zone` is only the picker's best guess at "today": the api clamps `to` in the business's zone and is the source of truth.
 */
export function ordersWindowOf(params: ParamReader, now: Date = new Date(), zone?: string | null): OrdersWindow {
  // the Commerce profile: no `window` is 30 days, 7d/30d/90d are the presets, anything else (an old `28d`, an unknown value, bad custom dates) is the 30-day default
  const w = resolveWindow(params, now, "commerce");
  if (w.window !== "custom") return { kind: "days", days: w.days };
  const today = dayInZone(now, zone);
  const to = w.to > today ? today : w.to;
  let from = w.from > to ? to : w.from;
  const floor = new Date(ms(to) - (ORDERS_RANGE_MAX_DAYS - 1) * DAY).toISOString().slice(0, 10);
  if (from < floor) from = floor;
  return { kind: "range", from, to, days: Math.round((ms(to) - ms(from)) / DAY) + 1 };
}
