"use client";

import { useQuery } from "@tanstack/react-query";
import { useContentHubIntegrations } from "@/hooks/use-content-hub-integrations";
import { tiktokContentApi } from "@/lib/api/tiktok-content";
import { scheduler } from "@/lib/scheduler/client";
import { TIKTOK_CHANNEL, tiktokAvailable, tiktokItemsInMotion } from "@/lib/tiktok-content-view";

/** Whether the Content engine shows TikTok to this org: the api's `tiktok` row says `available` (a preview org). Everyone else keeps the coming-soon card. */
export function useTikTokAvailable(): { available: boolean; loading: boolean; error: boolean; refetch: () => void } {
  const q = useContentHubIntegrations();
  return { available: tiktokAvailable(q.data?.integrations), loading: q.isLoading, error: q.isError && !q.data, refetch: () => void q.refetch() };
}

/** The connected TikTok account and what it may post. ONE hook for the page and the post sheet, so both read the same cache entry. */
export function useTikTokCreatorInfo() {
  return useQuery({
    queryKey: ["tiktok", "creator-info"],
    queryFn: () => tiktokContentApi.creatorInfo(),
    staleTime: 60_000,
    retry: false,
  });
}

/** The account's and its videos' numbers for Results, read live from TikTok. Refreshed on demand; TikTok's counts move slowly. */
export function useTikTokInsights(enabled: boolean) {
  return useQuery({
    queryKey: ["tiktok", "insights"],
    queryFn: () => tiktokContentApi.insights(),
    enabled,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    retry: false,
  });
}

/** The key the TikTok items live under. The compose and post sheets invalidate it. */
export const TIKTOK_ITEMS_KEY = ["scheduler:items", "tiktok"] as const;

const DAY_MS = 24 * 60 * 60 * 1000;

/** One TikTok item by id, read when a link names an item the list above does not hold. `enabled` only once the list has loaded without it. */
export function useTikTokItem(itemId: string | null, enabled: boolean) {
  return useQuery({
    queryKey: ["scheduler:item", "tiktok", itemId],
    enabled: enabled && !!itemId,
    queryFn: () => scheduler.getItem(itemId!, TIKTOK_CHANNEL),
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    retry: false,
  });
}

/** Every TikTok item the scheduler holds for this business, from the last 90 days to a year ahead. */
export function useTikTokItems(enabled: boolean) {
  return useQuery({
    queryKey: TIKTOK_ITEMS_KEY,
    enabled,
    queryFn: () => {
      const now = Date.now();
      return scheduler.listItems({
        channel: TIKTOK_CHANNEL,
        from: new Date(now - 90 * DAY_MS),
        to: new Date(now + 365 * DAY_MS),
        limit: 100,
      });
    },
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    // While a post is on its way, ask again every 10 s so the row shows what TikTok answered (posted, refused, inbox) without a reload.
    refetchInterval: (query) => (tiktokItemsInMotion(query.state.data?.items ?? []) ? 10_000 : false),
  });
}
