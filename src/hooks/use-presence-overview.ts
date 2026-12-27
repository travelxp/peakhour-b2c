"use client";

import { useQuery } from "@tanstack/react-query";
import { presenceApi } from "@/lib/api/presence";
import { OVERVIEW_MAX_DAYS, overviewQueryKey } from "@/lib/presence-overview";
import { useAuth } from "@/providers/auth-provider";

/**
 * The whole Presence overview in one request (figures for every shop, the shops table, reputation, what Peakhour did). The key carries the business, so a
 * business switch never shows another business's figures. A window over 90 days is not asked for (`tooLong`): the page says so instead.
 */
export function usePresenceOverview(w: { from: string; to: string; days: number }, location: string | undefined, network: string | undefined, enabled: boolean) {
  const { business } = useAuth();
  const tooLong = w.days > OVERVIEW_MAX_DAYS;
  const q = useQuery({
    queryKey: overviewQueryKey(business?._id, w.from, w.to, location, network),
    queryFn: () => presenceApi.overview({ from: w.from, to: w.to, location, network }),
    enabled: Boolean(business?._id) && enabled && !tooLong,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });
  return { ...q, tooLong };
}
