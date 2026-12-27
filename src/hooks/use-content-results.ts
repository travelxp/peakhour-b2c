"use client";

import { useQuery } from "@tanstack/react-query";
import type { ConsoleWindow } from "@/components/console/window";
import { contentResultsApi, type FollowerPlatform } from "@/lib/api/content-results";

const QUERY = { staleTime: 5 * 60_000, refetchOnWindowFocus: false, retry: 1 } as const;

/** Sales credited to posts, X views, newsletter opens and the ranked posts for the window (and the one before when compare is on). */
export function useContentResults(w: ConsoleWindow, opts: { rankBy?: "engagement" | "sales"; limit?: number; enabled?: boolean } = {}) {
  return useQuery({
    queryKey: ["content-results", w.from, w.to, w.prevFrom, w.prevTo, opts.rankBy ?? "engagement", opts.limit ?? 10],
    enabled: opts.enabled ?? true,
    ...QUERY,
    queryFn: () => contentResultsApi.read({ from: w.from, to: w.to, prevFrom: w.prevFrom, prevTo: w.prevTo, rankBy: opts.rankBy, limit: opts.limit }),
  });
}

/** The follower trend of a connected LinkedIn or Facebook page. Disabled for any other channel. */
export function useFollowerSeries(channel: string, days: number, enabled = true) {
  const platform = channel === "linkedin" || channel === "facebook" ? (channel as FollowerPlatform) : null;
  return useQuery({
    queryKey: ["content-followers", platform, days],
    enabled: enabled && platform !== null,
    ...QUERY,
    queryFn: () => contentResultsApi.followers(platform as FollowerPlatform, days),
  });
}
