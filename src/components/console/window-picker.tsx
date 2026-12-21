"use client";

import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";
import { dayInZone } from "@/lib/orders-window";
import { DEFAULT_WINDOW, WINDOW_PRESETS, profileForPath, resolveWindow, windowParams, type ConsoleWindow, type WindowKey } from "./window";

/**
 * The page's time window, read from the URL (`?window=7d|28d|90d|custom`, `?compare=off`, `&from=&to=` for custom).
 * Default 28d against the prior 28; a page under /dashboard/commerce gets 7d | 30d | 90d and 30d against the prior 30. Returns `{from,to,prevFrom,prevTo,label}` (+ `window`, `compare`, `compareLabel`, `days`) and `set`
 * to change it. Dates are UTC "YYYY-MM-DD"; `prevFrom`/`prevTo` are null when compare is off.
 * Example: `const w = useWindow(); useThing({ from: w.from, to: w.to });`
 * With `timeZone`, "today" is that zone's calendar day (a business ahead of UTC at 02:00 is already on the next day), so Custom keeps today.
 */
export function useWindow(timeZone: string | null = null): ConsoleWindow & { set: (next: Parameters<typeof windowParams>[0]) => void } {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const profile = profileForPath(pathname);
  const win = React.useMemo(() => {
    const now = new Date();
    // noon on the zone's date: resolveWindow reads the UTC date of what it is given
    return resolveWindow(params ?? new URLSearchParams(), timeZone ? new Date(`${dayInZone(now, timeZone)}T12:00:00.000Z`) : now, profile);
  }, [params, profile, timeZone]);
  const set = React.useCallback(
    (next: Parameters<typeof windowParams>[0]) => {
      const q = windowParams(next, new URLSearchParams(params?.toString() ?? ""), profile).toString();
      router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
    },
    [params, pathname, router, profile],
  );
  return { ...win, set };
}

const SEG = "inline-flex overflow-hidden rounded-lg border bg-card text-sm";
const SEG_BTN = "whitespace-nowrap border-r px-2.5 py-1 last:border-r-0 focus-visible:outline-2 focus-visible:outline-ring";
const SEG_ON = "bg-primary text-primary-foreground";

/**
 * `7d | 28d | 90d | Custom` (`7d | 30d | 90d` on a Commerce page) plus the compare switch ("vs prior 28 days" / "Off"), both kept in the URL. Put it in the PageHeader `actions`
 * of every results or home page. A block that cannot follow the window must say its own window in its source line.
 * Custom shows two date inputs. `compare={false}` hides the compare switch for a page that has no prior window; `custom={false}` hides Custom for a page whose api reads only the presets; `noFuture` stops the custom dates at today in `timeZone` (UTC when none); `minDate` and `maxDays` hold Custom to what the page's data can answer (an older start or a longer span is clamped, never sent to fail). Example: `<PageHeader title="Results" actions={<WindowPicker />} />`
 */
export function WindowPicker({ className, compare = true, custom = true, noFuture = false, timeZone = null, minDate, maxDays }: { className?: string; compare?: boolean; custom?: boolean; noFuture?: boolean; timeZone?: string | null; /** The oldest day Custom may start on (the page's data stops there). */ minDate?: string; /** The longest Custom window, in days (a longer one is clamped to it). */ maxDays?: number }) {
  const w = useWindow(timeZone);
  // `noFuture`: a page whose data cannot exist after today (orders) stops both dates at today, and a typed later date is clamped to it
  const today = dayInZone(new Date(), timeZone);
  const cap = (d: string) => (noFuture && d > today ? today : d);
  const floor = (d: string) => (minDate && d < minDate ? minDate : d);
  const addDay = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00.000Z`) + n * 86_400_000).toISOString().slice(0, 10);
  /** from/to held to the oldest day and the longest span: the end moves when the start was typed, the start when the end was. */
  const fit = (from: string, to: string, edited: "from" | "to"): { from: string; to: string } => {
    let f = floor(cap(from));
    let t = cap(to);
    if (maxDays && t > addDay(f, maxDays - 1)) {
      if (edited === "from") t = addDay(f, maxDays - 1);
      else f = floor(addDay(t, -(maxDays - 1)));
    }
    return { from: f, to: t };
  };
  const choose = (k: WindowKey) => w.set(k === "custom" ? { window: "custom", ...fit(w.from, w.to, "from") } : { window: k });
  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)} data-slot="window-picker">
      <div role="group" aria-label="Time window" className={SEG}>
        {[...(w.presets ?? WINDOW_PRESETS), ...(custom ? (["custom"] as const) : [])].map((k) => (
          <button key={k} type="button" aria-pressed={w.window === k} className={cn(SEG_BTN, w.window === k && SEG_ON)} onClick={() => choose(k)}>
            {k === "custom" ? "Custom" : k}
          </button>
        ))}
      </div>
      {compare && (
      <div role="group" aria-label="Compare with the window before" className={SEG}>
        <button type="button" aria-pressed={w.compare} className={cn(SEG_BTN, w.compare && SEG_ON)} onClick={() => w.set({ compare: true })}>
          vs prior {w.days} days
        </button>
        <button type="button" aria-pressed={!w.compare} className={cn(SEG_BTN, !w.compare && SEG_ON)} onClick={() => w.set({ compare: false })}>
          Off
        </button>
      </div>
      )}
      {custom && w.window === "custom" && (
        <div className="flex items-center gap-1.5 text-sm">
          <label className="sr-only" htmlFor="window-from">From</label>
          <input id="window-from" type="date" value={w.from} min={[minDate, maxDays !== undefined ? addDay(w.to, -(maxDays - 1)) : undefined].filter(Boolean).sort().pop()} max={noFuture ? cap(w.to) : w.to} onChange={(e) => e.target.value && w.set({ window: "custom", ...fit(e.target.value, w.to, "from") })} className="rounded-lg border bg-card px-2 py-1" />
          <span aria-hidden>to</span>
          <label className="sr-only" htmlFor="window-to">To</label>
          <input id="window-to" type="date" value={w.to} min={w.from} max={[noFuture ? today : undefined, maxDays !== undefined ? addDay(w.from, maxDays - 1) : undefined].filter(Boolean).sort()[0]} onChange={(e) => e.target.value && w.set({ window: "custom", ...fit(w.from, e.target.value, "to") })} className="rounded-lg border bg-card px-2 py-1" />
        </div>
      )}
    </div>
  );
}

export { DEFAULT_WINDOW };
