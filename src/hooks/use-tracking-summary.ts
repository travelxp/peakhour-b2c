"use client";

import { useQuery } from "@tanstack/react-query";
import { growthApi, type TrackingWindow } from "@/lib/api/growth";

/** Order attribution, click capture and each channel's tag for the active business. A read, so a few minutes old is fine. */
export function useTrackingSummary(window: TrackingWindow = "28d") {
  return useQuery({ queryKey: ["growth-tracking", window], queryFn: () => growthApi.trackingSummary(window), staleTime: 2 * 60 * 1000 });
}
