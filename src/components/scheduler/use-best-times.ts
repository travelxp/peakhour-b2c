"use client";

/**
 * useBestTimes: the business's best time to post on each of the selected channels (GET /v1/content/best-times), keyed by channel. A failed read is no data, never an error on the
 * composer: the line simply does not show.
 */
import { useMemo } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { bestTimes, type BestTimeView } from "@/lib/scheduler/best-times";

export function useBestTimes(channels: readonly string[]): Record<string, BestTimeView> {
  return useBestTimesState(channels).views;
}

/** The same answer, and whether the read has SETTLED (answered or failed): a screen that makes a time out of the best time waits for it, and never forever when the read fails. */
export function useBestTimesState(channels: readonly string[]): { views: Record<string, BestTimeView>; settled: boolean } {
  const key = [...new Set(channels)].sort();
  const { data, isPending, fetchStatus } = useQuery({
    queryKey: ["content:best-times", key],
    queryFn: () => bestTimes.get(key),
    enabled: key.length > 0,
    // the api rewrites it once a week
    staleTime: 10 * 60_000,
    retry: 1,
    // adding a channel keeps the other channels' lines on screen while the new read comes back
    placeholderData: keepPreviousData,
  });
  const views = useMemo(() => Object.fromEntries((data?.channels ?? []).map((v) => [v.channel, v])), [data]);
  // no channels asked = nothing to wait for; a disabled or failed read is settled too (the page then uses tomorrow 9:00, as before)
  return { views, settled: key.length === 0 || !isPending || fetchStatus === "idle" };
}
