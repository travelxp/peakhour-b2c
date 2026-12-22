/** Pure maths behind WindowPicker / useWindow: no React, so it is unit tested. Dates are UTC "YYYY-MM-DD". */

import { COMMERCE_WINDOW_DAYS } from "@/lib/commerce-window";

/** ONE window on every Console page (owner 2026-12-21: 30 days everywhere; FIGS). An old link that says `window=28d` reads as the default. */
export const WINDOW_PRESETS = ["7d", `${COMMERCE_WINDOW_DAYS}d` as "30d", "90d"] as const;
/** Kept for the Commerce pages that name it: the same presets. */
export const COMMERCE_WINDOW_PRESETS = WINDOW_PRESETS;
export type WindowKey = (typeof WINDOW_PRESETS)[number] | (typeof COMMERCE_WINDOW_PRESETS)[number] | "custom";
export const DEFAULT_WINDOW: WindowKey = `${COMMERCE_WINDOW_DAYS}d` as WindowKey;
export const COMMERCE_DEFAULT_WINDOW: WindowKey = DEFAULT_WINDOW;
export type WindowProfile = "console" | "commerce";
/** Commerce lives under /dashboard/commerce; its pages read the commerce profile with no change of their own. */
export const profileForPath = (pathname: string | null | undefined): WindowProfile => (pathname === "/dashboard/commerce" || pathname?.startsWith("/dashboard/commerce/") ? "commerce" : "console");
const presetsOf = (profile: WindowProfile): readonly WindowKey[] => (profile === "commerce" ? COMMERCE_WINDOW_PRESETS : WINDOW_PRESETS);
const defaultOf = (profile: WindowProfile): WindowKey => (profile === "commerce" ? COMMERCE_DEFAULT_WINDOW : DEFAULT_WINDOW);
const middleDays = (_profile: WindowProfile): number => COMMERCE_WINDOW_DAYS;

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
  /** The preset keys this page offers, in order (Custom is added by the picker). */
  presets?: readonly WindowKey[];
}

const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const ms = (d: string) => Date.parse(`${d}T00:00:00.000Z`);
const isDate = (s: string | null | undefined): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(ms(s));

export type ParamReader = { get(name: string): string | null };

/**
 * Resolve `?window=7d|30d|90d|custom` (+ `&from=&to=` for custom) and `?compare=0|off` into concrete dates.
 * Default is 30 days against the prior 30 on every page. A custom range with a bad or reversed pair falls back to the default.
 * `now` is injectable for tests.
 */
export function resolveWindow(params: ParamReader, now: Date = new Date(), profile: WindowProfile = "console"): ConsoleWindow {
  const raw = params.get("window");
  const compareRaw = params.get("compare");
  const compare = !(compareRaw === "0" || compareRaw === "off" || compareRaw === "false");
  const today = ms(iso(now.getTime()));

  const presets = presetsOf(profile);
  const fallback = defaultOf(profile);
  let key: WindowKey = (presets as readonly string[]).includes(raw ?? "") ? (raw as WindowKey) : fallback;
  let days: number;
  let to = today;
  let from: number;
  if (raw === "custom" && isDate(params.get("from")) && isDate(params.get("to")) && ms(params.get("from")!) <= ms(params.get("to")!)) {
    key = "custom";
    from = ms(params.get("from")!);
    to = ms(params.get("to")!);
    days = Math.round((to - from) / DAY) + 1;
  } else {
    if (key === "custom") key = fallback;
    days = key === "7d" ? 7 : key === "90d" ? 90 : middleDays(profile);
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
    presets,
  };
}

/** Query string for a window choice; defaults are left out so the plain URL stays clean. */
export function windowParams(next: { window?: WindowKey; compare?: boolean; from?: string; to?: string }, current: URLSearchParams, profile: WindowProfile = "console"): URLSearchParams {
  const p = new URLSearchParams(current.toString());
  if (next.window !== undefined) {
    if (next.window === defaultOf(profile)) p.delete("window");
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
