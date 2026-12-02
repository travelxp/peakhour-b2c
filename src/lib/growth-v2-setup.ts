/**
 * GM-2: what Growth home says before there is a plan.
 *
 * Two pure pieces, so neither needs a screen to be tested: which ad channels a merchant can start a campaign on by hand (and
 * where), and whether a plan they sent is still waiting for its WhatsApp confirmation.
 */
import { ADS_ROUTE } from "@/lib/growth-v2-nav";
import { adsChannelConnectionState, ADS_CHANNELS, type AdsChannelKey, type AdsIntegrationRow } from "@/app/(site)/dashboard/ads/ads-channels";

export const CONNECT_AD_ACCOUNT_HREF = "/dashboard/integrations";

export interface ManualCampaignLink {
  key: AdsChannelKey;
  label: string;
  href: string;
}

/**
 * Where each channel's New campaign opens. Meta and X open their dialog (`?new=1`); Google's New campaign button is on its panel;
 * LinkedIn has no New campaign (a campaign there is a boosted post, made from Content), so it is not offered here.
 */
const ENTRY: Partial<Record<AdsChannelKey, { label: string; query: string }>> = {
  meta: { label: "Create a Meta campaign", query: "channel=meta&new=1" },
  google: { label: "Create a Google campaign", query: "channel=google" },
  x: { label: "Create an X campaign", query: "channel=x&new=1" },
};

/** True when ANY ad channel has a connection, even a stale one or one with no manual entry (LinkedIn): "Connect an ad account" would be wrong. */
export function hasAdConnection(integrations: readonly AdsIntegrationRow[]): boolean {
  return ADS_CHANNELS.some((c) => adsChannelConnectionState(integrations, c) !== "absent");
}

/** One link per CONNECTED channel that has a way in, in the hub's selector order. A stale connection cannot create, so it is not offered. */
export function manualCampaignLinks(integrations: readonly AdsIntegrationRow[]): ManualCampaignLink[] {
  const links: ManualCampaignLink[] = [];
  for (const channel of ADS_CHANNELS) {
    const entry = ENTRY[channel.key];
    if (!entry) continue;
    if (adsChannelConnectionState(integrations, channel) !== "connected") continue;
    links.push({ key: channel.key, label: entry.label, href: `${ADS_ROUTE}?${entry.query}` });
  }
  return links;
}
