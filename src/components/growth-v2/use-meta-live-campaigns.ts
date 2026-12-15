"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { metaAdsApi } from "@/lib/api/meta-ads";
import type { CampaignRow } from "@/lib/growth-console";
import { META_INSIGHTS_MAX_CAMPAIGNS, classifyMetaAccounts, metaAdsNeedsReconnect } from "@/lib/meta-ads-view";
import { mergeMetaLive, type MetaAccountRead } from "@/lib/meta-live-campaigns";
import { useAuth } from "@/providers/auth-provider";

const STALE = 60_000;

/** One read of the ad accounts the login reaches, then one of campaigns for each account THIS BUSINESS HAS ENABLED (the Campaigns table's, and its time-zone-less list's). */
export async function readMetaLive(): Promise<{ reads: MetaAccountRead[]; failed: boolean; accounts: Array<{ id: string; name: string }> }> {
  const accounts = await metaAdsApi.listAdAccounts().catch((e: unknown) => (metaAdsNeedsReconnect(e) ? null : "failed"));
  if (accounts === null) return { reads: [], failed: false, accounts: [] };
  if (accounts === "failed") return { reads: [], failed: true, accounts: [] };
  const c = classifyMetaAccounts(accounts);
  const targets = c.enabled.map((account) => ({ account, pauseOnly: false }));
  const out = await Promise.all(targets.map(async (t): Promise<MetaAccountRead | "failed"> => {
    try {
      return { account: { id: t.account.id, name: t.account.name, currency: t.account.currency }, campaigns: (await metaAdsApi.listCampaigns(t.account.id)).campaigns, pauseOnly: t.pauseOnly };
    } catch {
      return "failed";
    }
  }));
  return { reads: out.filter((r): r is MetaAccountRead => r !== "failed"), failed: out.includes("failed"), accounts: targets.map((t) => ({ id: t.account.id, name: t.account.name })) };
}

/**
 * The Instagram and Facebook rows of the Campaigns table, made live: ONE read of the ad accounts the login reaches, then ONE read of campaigns for each account THIS BUSINESS HAS ENABLED
 * (never one per row; ★an account the business has not enabled is never read, since with an agency login it holds another client's campaigns), cached per business for a minute and never refetched on a bare tab focus (every read spends Meta's rate budget). Then, only for campaigns made in Meta Ads Manager, one figures read per window
 * for their spend. The api answers each read for the session's own business only, so nothing of another business is listed. Off unless Instagram and Facebook are connected.
 * A failed read lists nothing more and says so (`failed`); the table is never blocked by it. A business that never connected has nothing to read, which is not a failure.
 */
export function useMetaLiveCampaigns(connected: boolean, base: readonly CampaignRow[], from: string, to: string) {
  const businessId = useAuth().business?._id ?? "none";
  const reads = useQuery({
    queryKey: ["growth-meta-live-campaigns", businessId],
    enabled: connected,
    retry: false,
    staleTime: STALE,
    refetchOnWindowFocus: false,
    queryFn: readMetaLive,
  });
  // The figures read is for campaigns Peakhour has no record of: the rest already carry their spend.
  const outsideIds = useMemo(
    () => (reads.data?.reads ?? []).flatMap((r) => r.campaigns.filter((c) => c.onRecord === false && c.status !== "DELETED").map((c) => c.id)).slice(0, META_INSIGHTS_MAX_CAMPAIGNS),
    [reads.data],
  );
  const insights = useQuery({
    queryKey: ["growth-meta-live-insights", businessId, outsideIds.join(","), from, to],
    enabled: connected && outsideIds.length > 0,
    retry: false,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    queryFn: () => metaAdsApi.insights(outsideIds, from, to),
  });
  const merged = useMemo(
    () => mergeMetaLive(base, reads.data?.reads ?? [], new Map((insights.data ?? []).map((i) => [i.campaignId, i] as const))),
    [base, reads.data, insights.data],
  );
  return { rows: merged.rows, live: merged.live, ready: reads.isSuccess, accounts: reads.data?.accounts ?? [], failed: reads.isError || reads.data?.failed === true, businessId };
}
