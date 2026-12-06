import { api } from "@/lib/api";

/**
 * The campaign page's Ads tab on Instagram and Facebook (G1b). Pausing and resuming an ad, and each ad's review state, are the channel's own routes in
 * `lib/api/meta-ads.ts`; this file is the two the Growth api adds: the approved ads you can add, and adding one.
 * ★Adding is owner or admin; the new ad is made PAUSED, so nothing new shows until it is switched on.
 */
const BASE = "/v1/growth/campaign-ads/meta";

export interface ApprovedMetaAd {
  id: string;
  headline: string | null;
  text: string | null;
  /** Pictures already in the ad account's library: an ad with none runs on the link's own preview. */
  pictures: number;
}

export const campaignAdsApi = {
  approved: () => api.get<{ ads: ApprovedMetaAd[] }>(`${BASE}/approved`).then((r) => r.ads),
  add: (campaignId: string, body: { adAccountId: string; adSetId: string; creativeId: string; /** The same key on a retry: the api finds the ad it already made. */ idempotencyKey?: string }) =>
    api.post<{ adId: string; status: "PAUSED" }>(`${BASE}/${encodeURIComponent(campaignId)}/ads`, body),
};
