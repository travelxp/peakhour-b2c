"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";
import { googleAdsApi } from "@/lib/api/google-ads";
import { linkedInAdsApi } from "@/lib/api/linkedin-ads";
import { xAdsApi } from "@/lib/api/x-ads";
import { tiktokAdsApi } from "@/lib/api/tiktok-ads";
import { getAdsChannel, panelConnection, type AdsIntegrationRow } from "@/app/(site)/dashboard/ads/ads-channels";
import { googleClocklessRows, linkedinClocklessRows, metaClocklessRows, tiktokClocklessRows, xClocklessRows, type ClocklessRow } from "@/lib/campaigns-no-clock";
import type { XAccountRead } from "@/lib/x-outside-campaigns";
import { useAuth } from "@/providers/auth-provider";
import { readMetaLive } from "./use-meta-live-campaigns";

const STALE = 60_000;

/**
 * The campaigns of every connected channel, read from each channel itself, for when the Campaigns table cannot be built (no business time zone).
 * Off unless `enabled`. A channel that is not connected is not read; one that fails to read is named in `failed` and the rest still list.
 * ★Only enabled ad accounts (Instagram and Facebook, X) and the business's own rows (Google, LinkedIn): the api answers each read for the session's business only.
 */
export function useCampaignsNoClock(enabled: boolean): { rows: ClocklessRow[]; loading: boolean; failed: boolean } {
  const businessId = useAuth().business?._id ?? "none";
  const integrations = useQuery({
    queryKey: ["content-hub-integrations"],
    enabled,
    staleTime: 30_000,
    queryFn: () => api.get<{ integrations: AdsIntegrationRow[] }>("/v1/integrations"),
  });
  const list = integrations.data?.integrations ?? [];
  const on = (key: "meta" | "x" | "google" | "linkedin") => enabled && integrations.isSuccess && panelConnection(list, getAdsChannel(key)).isConnected;
  const tiktokOn = enabled && integrations.isSuccess && panelConnection(list, { providerKey: "tiktok_ads" }).isConnected;

  const meta = useQuery({ queryKey: ["growth-clockless-meta", businessId], enabled: on("meta"), retry: false, staleTime: STALE, refetchOnWindowFocus: false, queryFn: readMetaLive });
  const x = useQuery({
    queryKey: ["growth-clockless-x", businessId],
    enabled: on("x"),
    retry: false,
    staleTime: STALE,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const { accounts, enabledIds } = await xAdsApi.listAccounts();
      // ★TENANT: only accounts THIS business enabled are read.
      const reads = await Promise.all(accounts.filter((a) => (enabledIds ?? []).includes(a.id)).map(async (account): Promise<XAccountRead | "failed"> => {
        try {
          return { account, campaigns: await xAdsApi.listCampaigns(account.id), funding: null };
        } catch {
          return "failed";
        }
      }));
      return { rows: xClocklessRows(reads.filter((r): r is XAccountRead => r !== "failed")), failed: reads.includes("failed") };
    },
  });
  const google = useQuery({ queryKey: ["growth-clockless-google", businessId], enabled: on("google"), retry: false, staleTime: STALE, refetchOnWindowFocus: false, queryFn: async () => googleClocklessRows((await googleAdsApi.listCampaigns()).campaigns) });
  const linkedin = useQuery({ queryKey: ["growth-clockless-linkedin", businessId], enabled: on("linkedin"), retry: false, staleTime: STALE, refetchOnWindowFocus: false, queryFn: async () => linkedinClocklessRows((await linkedInAdsApi.managedCampaigns()).campaigns) });

  // ★An api that predates the list answers 404: that is no rows, not a failure, so this can ship before it.
  const tiktok = useQuery({
    queryKey: ["growth-clockless-tiktok", businessId],
    enabled: tiktokOn,
    retry: false,
    staleTime: STALE,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      try {
        return tiktokClocklessRows((await tiktokAdsApi.listCampaigns()).campaigns);
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) return [];
        throw err;
      }
    },
  });

  const rows = useMemo(
    () => [...metaClocklessRows(meta.data?.reads ?? []), ...(x.data?.rows ?? []), ...(google.data ?? []), ...(linkedin.data ?? []), ...(tiktok.data ?? [])],
    [meta.data, x.data, google.data, linkedin.data, tiktok.data],
  );
  const loading = enabled && (integrations.isPending || [meta, x, google, linkedin, tiktok].some((q) => q.isPending && q.fetchStatus !== "idle"));
  const failed = enabled && (integrations.isError || [meta, x, google, linkedin, tiktok].some((q) => q.isError) || meta.data?.failed === true || x.data?.failed === true);
  return { rows, loading, failed };
}
