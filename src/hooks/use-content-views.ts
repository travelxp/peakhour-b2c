"use client";

import { useMemo } from "react";
import { useHomeSummary } from "@/hooks/use-home-summary";
import { contentViews, useContentNumbers, type ContentViews } from "@/hooks/use-content-numbers";
import { channelName } from "@/lib/channel-catalogue";
import { contentChannelKey, type ContentChannelKey } from "@/lib/content-console";
import type { ConsoleWindow } from "@/components/console/window";

/**
 * Home's Post views: the SAME figure as the Views tile on Content home and Content Results (`contentViews` over `useContentNumbers`, same query keys, so a visit to
 * Content costs Home nothing and the reverse). `enabled` false (a business with a store shows no such tile) makes no channel read at all.
 * Returns null while off, and when no channel that can report views is connected (nothing to say).
 */
export function useHomeViews(w: ConsoleWindow, enabled: boolean): ContentViews | null {
  const summary = useHomeSummary({ enabled });
  const connected = useMemo(() => {
    if (!enabled || !summary.data) return null;
    const s = new Set<ContentChannelKey>();
    for (const c of summary.data.channels) {
      const k = contentChannelKey(c.key);
      if (k && c.health !== "disconnected") s.add(k);
    }
    return s;
  }, [enabled, summary.data]);
  const numbers = useContentNumbers(w, connected);
  const views = contentViews(numbers, { summaryFailed: summary.isError, connectedKnown: connected !== null, channelName });
  if (!enabled) return null;
  if (views.state === "na" && !summary.isError && !numbers.some((r) => r.status === "error") && (connected?.size ?? 0) === 0) return null;
  return views;
}
