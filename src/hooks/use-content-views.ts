"use client";

import { useEffect, useMemo, useState } from "react";
import { useHomeSummary } from "@/hooks/use-home-summary";
import { VIEW_CAPABLE, completeWindow, contentViews, useContentNumbers, type ContentViews } from "@/hooks/use-content-numbers";
import { channelName } from "@/lib/channel-catalogue";
import { contentChannelKey, type ContentChannelKey } from "@/lib/content-console";
import { resolveWindow, type ConsoleWindow } from "@/components/console/window";

/**
 * The window Home asks channels about: the last `days` whole days ending TODAY (UTC), as the Home tiles (`useHomeTiles(days)`) and compared with the `days` before. Pure.
 */
export function homeChannelWindow(days: number, compare: boolean, now: Date = new Date()): ConsoleWindow {
  const d = Math.min(Math.max(Math.floor(days), 1), 90);
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const p = new URLSearchParams({ window: "custom", from: new Date(today.getTime() - (d - 1) * 86_400_000).toISOString().slice(0, 10), to: today.toISOString().slice(0, 10) });
  if (!compare) p.set("compare", "off");
  return resolveWindow(p, now);
}

/** True once the connected channels are known and at least one can report views. Pure. */
export function canReportViews(connected: ReadonlySet<ContentChannelKey> | null): boolean {
  return connected !== null && [...connected].some((k) => VIEW_CAPABLE.has(k));
}

/** Today (UTC) by the real clock, as Results reads it, refreshed when the day changes (a tab left open across midnight). */
function useToday(): string {
  const [today, setToday] = useState(() => new Date().toISOString().slice(0, 10));
  useEffect(() => {
    const id = setInterval(() => setToday(new Date().toISOString().slice(0, 10)), 60_000);
    return () => clearInterval(id);
  }, []);
  return today;
}

/**
 * Post views follows the Performance tiles' last-N-days rule (round 3), not the page's custom range, on purpose.
 * Home's Post views: the SAME figure as the Views tile on Content home and Content Results (`contentViews` over `useContentNumbers`, same query keys, so a visit to
 * Content costs Home nothing and the reverse). `storeless` is whether the business has no store (only then is there such a tile): null until known, false makes
 * no channel read at all. The channel summary starts at once, not after the tiles. Returns null when there is nothing to say.
 */
export function useHomeViews(days: number, compare: boolean, storeless: boolean | null): { views: ContentViews | null; resolved: boolean; compareLabel: string } {
  const summary = useHomeSummary({ enabled: storeless !== false });
  const connected = useMemo(() => {
    if (storeless !== true || !summary.data) return null;
    const s = new Set<ContentChannelKey>();
    for (const c of summary.data.channels) {
      const k = contentChannelKey(c.key);
      if (k && VIEW_CAPABLE.has(k) && c.health !== "disconnected") s.add(k);
    }
    return s;
  }, [storeless, summary.data]);
  const today = useToday();
  const w = useMemo(() => homeChannelWindow(days, compare, new Date(`${today}T12:00:00.000Z`)), [days, compare, today]);
  const numbers = useContentNumbers(w, connected, { followers: false });
  // the real length of the span the figure covers (it ends yesterday): "vs prior 27 days"
  const cw = completeWindow(w);
  const compareLabel = cw.compareLabel;
  // Home decides whether the Post views tile exists before it draws the row: resolved once the connected channels answered (or the business has a store)
  const resolved = storeless === false || (storeless === true && (!!summary.data || summary.isError));
  if (storeless !== true) return { views: null, resolved, compareLabel };
  // nothing to say until the connected channels are known and one of them can report views (then the tile stays: it never appears and vanishes); a failed summary read with nothing known gives no tile (never a "couldn't read" tile to a business with no socials)
  // a window with no complete day (one day ending today): no tile at all, never "No complete day yet" on Home
  if (cw.empty || !canReportViews(connected)) return { views: null, resolved, compareLabel };
  const views = contentViews(numbers, { summaryFailed: false, connectedKnown: true, compare, channelName });
  return { views, resolved, compareLabel };
}
