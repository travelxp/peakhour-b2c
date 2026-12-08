import { api } from "@/lib/api";

/**
 * Client for `/v1/tiktok/ads` (peakhour-api `routes/tiktok-ads/campaigns.ts`): the one managed campaign the console's campaign page reads, and the
 * status write. Budget and the other live edits go through `campaignEditApi` (the api's live-edit channel for TikTok), not here.
 */
export interface TikTokManagedCampaign {
  id: string;
  name: string;
  /** The row's status: draft, active, paused, completed, archived. */
  status: string;
  objective?: string;
  currency?: string;
  adAccountId?: string;
  /** TikTok has confirmed the campaign (false while a create is still being settled). */
  confirmed: boolean;
  budget: { daily?: number; total?: number; spent?: number };
  schedule: { startsAt?: string; endsAt?: string };
  stats: { impressions?: number; clicks?: number; spend?: number };
}

export const tiktokAdsApi = {
  getCampaign: (id: string) => api.get<TikTokManagedCampaign>(`/v1/tiktok/ads/campaigns/${encodeURIComponent(id)}`),
  /** The ads TikTok holds for one of this business's campaigns, read live. `status` is TikTok's own word, lower-cased; absent when TikTok sent none. */
  listAds: (id: string) => api.get<{ ads: Array<{ id: string; name: string; status?: string }>; more?: boolean }>(`/v1/tiktok/ads/campaigns/${encodeURIComponent(id)}/ads`),
  setAdStatus: (id: string, adId: string, status: "ACTIVE" | "PAUSED") => api.patch<unknown>(`/v1/tiktok/ads/campaigns/${encodeURIComponent(id)}/ads/${encodeURIComponent(adId)}/status`, { status }),
  setStatus: (id: string, status: "ACTIVE" | "PAUSED") => api.patch<unknown>(`/v1/tiktok/ads/campaigns/${encodeURIComponent(id)}/status`, { status }),
};
