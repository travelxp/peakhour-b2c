"use client";

import { useQuery } from "@tanstack/react-query";
import { useOptionalAuth } from "@/providers/auth-provider";
import { googleAdsApi } from "@/lib/api/google-ads";
import { GOOGLE_BIDDING_HISTORY_UNREAD, googleBiddingWarning } from "@/lib/google-bidding-view";
import type { CampaignDetail } from "./use-campaign-detail";

/**
 * The conversions Google has seen on this campaign's ad account (`GET /bidding/history`), shown at the end of the Settings tab, after the setting groups (the Bidding row sits in one of
 * them): target bidding (Target CPA, Target ROAS) works best with at least the number Google advises. The warning is shown beside a target strategy and never stops a change.
 */
export function GoogleBiddingHistory({ detail }: { detail: CampaignDetail }) {
  const business = useOptionalAuth()?.business;
  const adAccountId = detail.adAccountId;
  const history = useQuery({ queryKey: ["growth-google-bidding-history", business?._id ?? "none", adAccountId], enabled: !!adAccountId, retry: false, staleTime: 5 * 60_000, queryFn: () => googleAdsApi.getBiddingHistory(adAccountId!) });
  if (!adAccountId) return null;
  const h = history.data?.history ?? (history.isError ? GOOGLE_BIDDING_HISTORY_UNREAD : undefined);
  if (!h) return null;
  const strategy = (detail.current.bidding as { strategy?: string } | undefined)?.strategy;
  const pick = strategy === "TARGET_CPA" || strategy === "TARGET_ROAS" ? strategy : "DEFAULT";
  const warning = googleBiddingWarning(pick, h);
  return (
    <p data-slot="bidding-history" className="rounded-lg border bg-muted/40 px-3 py-2 text-sm">
      <b>Conversions Google has seen</b>{" "}
      <span className="text-muted-foreground">{h.conversions30d === null ? `Could not be read for the last ${h.days} days.` : `${Math.round(h.conversions30d * 100) / 100} in the last ${h.days} days on this ad account. Google advises at least ${h.minimum} before bidding to a target.`}</span>
      {warning && <span className="mt-1 block text-micro text-muted-foreground">{warning}</span>}
    </p>
  );
}
