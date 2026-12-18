"use client";

import { useMemo } from "react";
import { useHomeSummary } from "@/hooks/use-home-summary";
import { contentViews, useContentNumbers, type ContentViews } from "@/hooks/use-content-numbers";
import { channelName } from "@/lib/channel-catalogue";
import { contentChannelKey, type ContentChannelKey } from "@/lib/content-console";
import { resolveWindow, type ConsoleWindow } from "@/components/console/window";

/** Channels whose numbers can include views (Threads, newsletters and anything not connected cannot). */
const VIEW_CAPABLE: ReadonlySet<ContentChannelKey> = new Set<ContentChannelKey>(["facebook", "instagram", "linkedin", "x", "tiktok"]);

/** The window Home asks channels about: never longer than 90 days (as the tiles and Google Analytics), same end day. Pure. */
export function clampedWindow(w: ConsoleWindow, maxDays = 90): ConsoleWindow {
  if (w.days <= maxDays) return w;
  const p = new URLSearchParams({ window: "custom", from: new Date(Date.parse(`${w.to}T00:00:00.000Z`) - (maxDays - 1) * 86_400_000).toISOString().slice(0, 10), to: w.to });
  if (!w.compare) p.set("compare", "off");
  return resolveWindow(p, new Date(`${w.to}T00:00:00.000Z`));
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
export function useHomeViews(w: ConsoleWindow, storeless: boolean | null): ContentViews | null {
  const summary = useHomeSummary();
  const connected = useMemo(() => {
    if (storeless !== true || !summary.data) return null;
    const s = new Set<ContentChannelKey>();
    for (const c of summary.data.channels) {
      const k = contentChannelKey(c.key);
      if (k && c.health !== "disconnected") s.add(k);
    }
    return s;
  }, [storeless, summary.data]);
  const numbers = useContentNumbers(useMemo(() => clampedWindow(w), [w]), connected);
  if (storeless !== true) return null;
  if (summary.isError) return contentViews(numbers, { summaryFailed: true, connectedKnown: false, channelName });
  const views = contentViews(numbers, { summaryFailed: false, connectedKnown: connected !== null, channelName });
  if (views.state !== "loading" && !hasViewChannel(numbers)) return null;
  return views;
}
