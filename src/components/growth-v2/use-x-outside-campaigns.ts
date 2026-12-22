"use client";

import { useQuery } from "@tanstack/react-query";
import { xAdsApi } from "@/lib/api/x-ads";
import type { CampaignRow } from "@/lib/growth-console";
import { outsideCampaignRows, type XAccountRead } from "@/lib/x-outside-campaigns";

/**
 * The X campaigns made outside Peakhour, in every ad account on the login: ONE read of the accounts, then ONE read of campaigns and of funding per account (never one per row).
 * The api answers each read for the session's own business only, and an account the business did not enable answers only campaigns it has on record, so nothing of another
 * business is listed. Cached for a minute; off unless X is connected. A failed read lists nothing and says so (`failed`): the table is never blocked by it.
 */
export function useXOutsideCampaigns(connected: boolean): { rows: CampaignRow[]; failed: boolean; ready: boolean } {
  const q = useQuery({
    queryKey: ["growth-x-outside-campaigns"],
    enabled: connected,
    retry: false,
    staleTime: 60_000,
    queryFn: async () => {
      const { accounts, enabledIds } = await xAdsApi.listAccounts();
      // ★TENANT: only accounts THIS business enabled are read. The login's other accounts may be another client's (an agency login): their campaigns and funding are never requested, never listed.
      const reads = await Promise.all(
        accounts.filter((a) => (enabledIds ?? []).includes(a.id)).map(async (account): Promise<XAccountRead | "failed"> => {
          try {
            const [campaigns, funding] = await Promise.all([xAdsApi.listCampaigns(account.id), xAdsApi.listFundingInstruments(account.id).catch(() => null)]);
            return { account, campaigns, funding };
          } catch {
            return "failed";
          }
        }),
      );
      return { rows: outsideCampaignRows(reads.filter((r): r is XAccountRead => r !== "failed")), failed: reads.includes("failed") };
    },
  });
  return { rows: q.data?.rows ?? [], failed: q.isError || q.data?.failed === true, ready: !connected || q.isSuccess };
}
