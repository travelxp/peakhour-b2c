/** Pure maths behind WindowPicker / useWindow: no React, so it is unit tested. Dates are UTC "YYYY-MM-DD". */

export const WINDOW_PRESETS = ["7d", "28d", "90d"] as const;
export type WindowKey = (typeof WINDOW_PRESETS)[number] | "custom";
export const DEFAULT_WINDOW: WindowKey = "28d";

export interface ConsoleWindow {
  window: WindowKey;
  compare: boolean;
  /** First day of the window, inclusive. */
  from: string;
  /** Last day of the window, inclusive. */
  to: string;
  /** The window before, same length; null when compare is off. */
  prevFrom: string | null;
  prevTo: string | null;
  /** Plain words: "Last 28 days compared with the 28 before". */
  label: string;
  /** Words for a delta line: "vs prior 28 days" ("" when compare is off). */
  compareLabel: string;
  /** Number of days in the window. */
  days: number;
}

const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const ms = (d: string) => Date.parse(`${d}T00:00:00.000Z`);
const isDate = (s: string | null | undefined): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(ms(s));

export type ParamReader = { get(name: string): string | null };

/**
 * Resolve `?window=7d|28d|90d|custom` (+ `&from=&to=` for custom) and `?compare=0|off` into concrete dates.
 * Default is 28 days against the prior 28. A custom range with a bad or reversed pair falls back to the default.
 * `now` is injectable for tests.
 */
export function resolveWindow(params: ParamReader, now: Date = new Date()): ConsoleWindow {
  const raw = params.get("window");
  const compareRaw = params.get("compare");
  const compare = !(compareRaw === "0" || compareRaw === "off" || compareRaw === "false");
  const today = ms(iso(now.getTime()));

  let key: WindowKey = (WINDOW_PRESETS as readonly string[]).includes(raw ?? "") ? (raw as WindowKey) : DEFAULT_WINDOW;
  let days: number;
  let to = today;
  let from: number;
  if (raw === "custom" && isDate(params.get("from")) && isDate(params.get("to")) && ms(params.get("from")!) <= ms(params.get("to")!)) {
    key = "custom";
    from = ms(params.get("from")!);
    to = ms(params.get("to")!);
    days = Math.round((to - from) / DAY) + 1;
  } else {
    if (key === "custom") key = DEFAULT_WINDOW;
    days = key === "7d" ? 7 : key === "90d" ? 90 : 28;
    from = to - (days - 1) * DAY;
  }
  const prevTo = from - DAY;
  const prevFrom = prevTo - (days - 1) * DAY;
  const span = key === "custom" ? `${iso(from)} to ${iso(to)}` : `Last ${days} days`;
  return {
    window: key,
    compare,
    from: iso(from),
    to: iso(to),
    prevFrom: compare ? iso(prevFrom) : null,
    prevTo: compare ? iso(prevTo) : null,
    label: compare ? `${span} compared with the ${days} before` : span,
    compareLabel: compare ? `vs prior ${days} days` : "",
    days,
  };
}

/** Query string for a window choice; defaults are left out so the plain URL stays clean. */
export function windowParams(next: { window?: WindowKey; compare?: boolean; from?: string; to?: string }, current: URLSearchParams): URLSearchParams {
  const p = new URLSearchParams(current.toString());
  if (next.window !== undefined) {
    if (next.window === DEFAULT_WINDOW) p.delete("window");
    else p.set("window", next.window);
    if (next.window !== "custom") {
      p.delete("from");
      p.delete("to");
    }
  }
  if (next.from) p.set("from", next.from);
  if (next.to) p.set("to", next.to);
  if (next.compare !== undefined) {
    if (next.compare) p.delete("compare");
    else p.set("compare", "off");
  }
  return p;
}
