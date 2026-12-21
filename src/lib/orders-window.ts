import { resolveWindow, type ParamReader } from "@/components/console/window";
import { COMMERCE_WINDOW_DAYS } from "@/lib/commerce-window";

/** What the Orders page asks the api for: a number of days, or a custom range of dates (both days included). */
export type OrdersWindow = { kind: "days"; days: number } | { kind: "range"; from: string; to: string; days: number };

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/**
 * The Orders page's window from the URL. ★NO `window` PARAM IS THE COMMERCE WINDOW (30 days, `COMMERCE_WINDOW_DAYS`), not the Console's 28-day default; a preset in the URL is that preset; a good custom
 * range is that range, with `to` never past today (a future day has no orders). A custom range with bad or reversed dates is the default again. Uses the Console's own `resolveWindow` for the dates.
 */
export function ordersWindowOf(params: ParamReader, now: Date = new Date()): OrdersWindow {
  const raw = params.get("window");
  if (raw === null) return { kind: "days", days: COMMERCE_WINDOW_DAYS };
  const w = resolveWindow(params, now);
  if (raw === "custom") {
    if (w.window !== "custom") return { kind: "days", days: COMMERCE_WINDOW_DAYS };
    const today = isoDay(now);
    const to = w.to > today ? today : w.to;
    const from = w.from > to ? to : w.from;
    return { kind: "range", from, to, days: Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1 };
  }
  if (w.window === "custom") return { kind: "days", days: COMMERCE_WINDOW_DAYS };
  // an unknown `window` value is no preset: the Commerce default
  return (["7d", "28d", "90d"] as const).includes(raw as "7d") ? { kind: "days", days: w.days } : { kind: "days", days: COMMERCE_WINDOW_DAYS };
}
