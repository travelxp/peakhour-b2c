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
 */
export function useWindow(): ConsoleWindow & { set: (next: Parameters<typeof windowParams>[0]) => void } {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const profile = profileForPath(pathname);
  const win = React.useMemo(() => resolveWindow(params ?? new URLSearchParams(), new Date(), profile), [params, profile]);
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
 * Custom shows two date inputs. `compare={false}` hides the compare switch for a page that has no prior window; `custom={false}` hides Custom for a page whose api reads only the presets; `noFuture` stops the custom dates at today in `timeZone` (UTC when none). Example: `<PageHeader title="Results" actions={<WindowPicker />} />`
 */
export function WindowPicker({ className, compare = true, custom = true, noFuture = false, timeZone = null, maxDays }: { className?: string; compare?: boolean; custom?: boolean; noFuture?: boolean; timeZone?: string | null; maxDays?: number }) {
  const w = useWindow();
  // `noFuture`: a page whose data cannot exist after today (orders) stops both dates at today, and a typed later date is clamped to it
  const today = dayInZone(new Date(), timeZone);
  const cap = (d: string) => (noFuture && d > today ? today : d);
  // `maxDays`: a page whose api refuses a longer window. The date just edited wins and the other end moves, so a picked custom window can never be longer than the page reads.
  const shift = (ymd: string, d: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + d * 86_400_000).toISOString().slice(0, 10);
  const fitFrom = (from: string) => (maxDays !== undefined && w.to > shift(from, maxDays - 1) ? shift(from, maxDays - 1) : w.to);
  const fitTo = (to: string) => (maxDays !== undefined && w.from < shift(to, -(maxDays - 1)) ? shift(to, -(maxDays - 1)) : w.from);
  const choose = (k: WindowKey) => w.set(k === "custom" ? { window: "custom", from: w.from, to: w.to } : { window: k });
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
          <input id="window-from" type="date" value={w.from} max={noFuture ? cap(w.to) : w.to} min={maxDays !== undefined ? shift(w.to, -(maxDays - 1)) : undefined} onChange={(e) => e.target.value && w.set({ window: "custom", from: cap(e.target.value), to: fitFrom(cap(e.target.value)) })} className="rounded-lg border bg-card px-2 py-1" />
          <span aria-hidden>to</span>
          <label className="sr-only" htmlFor="window-to">To</label>
          <input id="window-to" type="date" value={w.to} min={w.from} max={noFuture ? today : maxDays !== undefined ? shift(w.from, maxDays - 1) : undefined} onChange={(e) => e.target.value && w.set({ window: "custom", from: fitTo(cap(e.target.value)), to: cap(e.target.value) })} className="rounded-lg border bg-card px-2 py-1" />
        </div>
      )}
    </div>
  );
}

export { DEFAULT_WINDOW };
