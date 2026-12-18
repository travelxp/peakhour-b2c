"use client";

import { useMemo } from "react";
import { useHomeSummary } from "@/hooks/use-home-summary";
import { VIEW_CAPABLE, contentViews, useContentNumbers, type ContentViews } from "@/hooks/use-content-numbers";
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

/** Whether Home has anything to say about views: at least one view-capable channel that was read (ok or error). Pure. */
export function hasViewChannel(numbers: ReadonlyArray<{ key: ContentChannelKey; status: string }>): boolean {
  return numbers.some((r) => VIEW_CAPABLE.has(r.key) && (r.status === "ok" || r.status === "error"));
}

/**
 * Home's Post views: the SAME figure as the Views tile on Content home and Content Results (`contentViews` over `useContentNumbers`, same query keys, so a visit to
 * Content costs Home nothing and the reverse). `storeless` is whether the business has no store (only then is there such a tile): null until known, false makes
 * no channel read at all. The channel summary starts at once, not after the tiles. Returns null when there is nothing to say.
 */
export function useHomeViews(days: number, compare: boolean, storeless: boolean | null, asOf: number | null): ContentViews | null {
  const summary = useHomeSummary({ enabled: storeless === true });
  const connected = useMemo(() => {
    if (storeless !== true || !summary.data) return null;
    const s = new Set<ContentChannelKey>();
    for (const c of summary.data.channels) {
      const k = contentChannelKey(c.key);
      if (k && c.health !== "disconnected") s.add(k);
    }
    return s;
  }, [storeless, summary.data]);
  // the day comes from when the tiles were last read, so a tab left open across UTC midnight takes the new day when the tiles refresh (no reads run before the tiles are known)
  const today = new Date(asOf ?? 0).toISOString().slice(0, 10);
  const w = useMemo(() => homeChannelWindow(days, compare, new Date(`${today}T12:00:00.000Z`)), [days, compare, today]);
  const numbers = useContentNumbers(w, connected);
  if (storeless !== true) return null;
  // nothing to say until the connected channels are known and one of them can report views; a failed summary read with nothing known gives no tile (never a "couldn't read" tile to a business with no socials)
  if (!canReportViews(connected)) return null;
  const views = contentViews(numbers, { summaryFailed: false, connectedKnown: true, compare, channelName });
  if (views.state !== "loading" && !hasViewChannel(numbers)) return null;
  return views;
}
