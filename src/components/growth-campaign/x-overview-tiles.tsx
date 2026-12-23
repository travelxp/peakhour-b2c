"use client";

import { useQuery } from "@tanstack/react-query";
import { Tile } from "@/components/console/tile";
import { xAdsApi } from "@/lib/api/x-ads";
import { xEngagement } from "@/lib/x-ads-money";
import { fmtNum } from "@/lib/number-format";

/** X's own figures for one campaign over the window (`GET /v1/x/ads/analytics`), read live. Off for any other channel and for a campaign with no ad account. */
export function useXAnalytics(channel: string, account: string | undefined, campaignId: string, from: string, to: string) {
  return useQuery({
    queryKey: ["growth-campaign-x-analytics", account ?? null, campaignId, from, to],
    enabled: channel === "x" && !!account,
    retry: false,
    staleTime: 60_000,
    queryFn: async () => {
      const rows = await xAdsApi.analytics({ accountId: account!, campaignIds: [campaignId], startDate: from, endDate: to });
      const a = rows.find((r) => r.id === campaignId);
      return a ? xEngagement(a) : null;
    },
  });
}

/** The two tiles X adds to the Overview: engagements and what each cost. A read that failed says so; no figure is never 0. */
export function XEngagementTiles({ read, money, windowLabel }: { read: ReturnType<typeof useXAnalytics>; money: (n: number) => string; windowLabel: string }) {
  const d = read.data;
  const why = read.isError ? "X did not answer just now" : read.isPending ? "Loading" : "X reports no figures for this window";
  return (
    <>
      <Tile label="Engagements" value={d ? fmtNum(d.engagements) : undefined} na={d ? undefined : why} source={d ? `X, read just now · ${windowLabel}` : undefined} />
      <Tile label="Cost per engagement" value={d?.costPerEngagement != null ? money(d.costPerEngagement) : undefined} na={d?.costPerEngagement != null ? undefined : d ? "No engagements in this window" : why} source={d ? "Spend divided by engagements" : undefined} />
    </>
  );
}
