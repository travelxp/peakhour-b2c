import { api } from "@/lib/api";
import type { SettingsChannelKey } from "@/lib/channel-settings-spec";

/**
 * One campaign's figures from the api's held day rows (`ana_performance_snapshots`), for any channel (Console redesign phase 4, G8). The api reads no platform for it, so a
 * figure it has not held is absent, never zero: `totals` is missing when the window holds no day, and `conversions` / `costPerResult` are missing where the channel does not
 * measure results for the campaign.
 */
export interface CampaignPerformance {
  found: true;
  campaignRowId: string;
  currency?: string;
  from: string;
  to: string;
  daysHeld: number;
  totals?: { impressions: number; clicks: number; spend: number; ctr?: number; cpc?: number; conversions?: number; costPerResult?: number };
  days: Array<{ date: string; impressions: number; clicks: number; spend: number; conversions?: number }>;
  /** The newest day held (a reporting day), not the time of the read. */
  asOf?: string;
}

export const campaignPerformanceApi = {
  read: (channel: SettingsChannelKey, id: string, from: string, to: string) =>
    api.get<CampaignPerformance>(`/v1/growth/campaign-edit/${encodeURIComponent(channel)}/${encodeURIComponent(id)}/performance`, { from, to }),
};
