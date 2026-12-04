/**
 * GM-2: what Growth home says before there is a plan.
 *
 * Pure pieces, so none needs a screen to be tested: how a merchant starts a campaign by hand on each ad channel (and where), and
 * whether any ad channel is connected.
 */
import { CAMPAIGNS_ROUTE } from "@/lib/growth-v2-nav";
import { adsChannelConnectionState, ADS_CHANNELS, type AdsChannelKey, type AdsIntegrationRow } from "@/app/(site)/dashboard/ads/ads-channels";

export const CONNECT_AD_ACCOUNT_HREF = "/dashboard/integrations";

export const LINKEDIN_BOOST_HREF = "/dashboard/growth/campaigns/new?channel=linkedin";

export type NewCampaignChannelKey = AdsChannelKey | "tiktok";
export type NewCampaignState = "connected" | "reconnect" | "connect" | "unavailable";

export interface NewCampaignOption {
  key: NewCampaignChannelKey;
  label: string;
  state: NewCampaignState;
  href: string | undefined;
  note: string;
}

/**
 * NC-1: where each channel's New campaign opens, in the order the merchant sees them. Meta, Google and X open their create form on
 * the Ads hub (`?new=1`); LinkedIn has no create on the hub (a campaign there is a boosted post), so it opens Growth, New campaign, for LinkedIn; TikTok
 * has no ad channel at all.
 */
const ORDER: Array<{ key: NewCampaignChannelKey; label: string; hub?: boolean }> = [
  { key: "meta", label: "Meta", hub: true },
  { key: "google", label: "Google", hub: true },
  { key: "x", label: "X", hub: true },
  { key: "linkedin", label: "LinkedIn" },
  { key: "tiktok", label: "TikTok" },
];

/** The one sentence under the New campaign button. True for every row: Meta, Google and X save paused, LinkedIn saves a draft. */
export const NEW_CAMPAIGN_SAVE_NOTE = "Nothing spends until you turn it on: campaigns are saved paused, LinkedIn boosts as drafts. No Growth setup needed.";

/**
 * The Ads hub URL that opens a channel's create form. On the hub, `hubSearch` is the current URL: the channel's own params (the
 * account the merchant is looking at) are kept, so the form opens on THAT account and not the default. Everything else is dropped.
 */
function hubHref(key: AdsChannelKey, hubSearch?: { get(name: string): string | null }): string {
  const search = new URLSearchParams({ channel: key });
  for (const owned of ADS_CHANNELS.find((c) => c.key === key)?.ownedParams ?? []) {
    const v = hubSearch?.get(owned);
    if (v) search.set(owned, v);
  }
  search.set("new", "1");
  return `${CAMPAIGNS_ROUTE}?${search.toString()}`;
}

/**
 * One row per channel, always the same five in the same order. A live connection opens the create flow; a stale one says Reconnect
 * and an absent one says Connect (both to Connected accounts); TikTok is never available. The caller decides what to show while the
 * connections load or failed to load: this never claims "not connected" for connections it was not given.
 */
export function newCampaignOptions(integrations: readonly AdsIntegrationRow[], hubSearch?: { get(name: string): string | null }): NewCampaignOption[] {
  return ORDER.map((o): NewCampaignOption => {
    if (o.key === "tiktok") return { key: "tiktok", label: o.label, state: "unavailable", href: undefined, note: "TikTok ads aren't in Peakhour yet" };
    const channel = ADS_CHANNELS.find((c) => c.key === o.key);
    const conn = channel ? adsChannelConnectionState(integrations, channel) : "absent";
    if (o.key === "linkedin") {
      // ★A BOOST NEEDS BOTH LINKEDIN CONNECTIONS. The page it opens lists the posts published through the content connection
      // (`linkedin_content`; without it the page is a Connect screen), and the boost itself is created through the ads connection
      // (`linkedin_ads`; the api refuses it without an active one). A stale content connection still shows the page, with its banner.
      const posts = adsChannelConnectionState(integrations, { providerKey: "linkedin_content" });
      if (posts === "absent" && conn !== "absent") return { key: o.key, label: o.label, state: "connect", href: CONNECT_AD_ACCOUNT_HREF, note: "Connect your LinkedIn posts to boost one" };
      if (conn === "absent" && posts !== "absent") return { key: o.key, label: o.label, state: "connect", href: CONNECT_AD_ACCOUNT_HREF, note: "Connect LinkedIn Ads to boost a post" };
      if (conn === "connected") return { key: o.key, label: o.label, state: "connected", href: LINKEDIN_BOOST_HREF, note: "Starts from one of your LinkedIn posts" };
    } else if (conn === "connected") {
      return { key: o.key, label: o.label, state: "connected", href: hubHref(o.key as AdsChannelKey, hubSearch), note: "" };
    }
    if (conn === "needs_reauth") return { key: o.key, label: o.label, state: "reconnect", href: CONNECT_AD_ACCOUNT_HREF, note: "The connection needs renewing" };
    return { key: o.key, label: o.label, state: "connect", href: CONNECT_AD_ACCOUNT_HREF, note: "Not connected yet" };
  });
}

/** What the row's action says: the verb the merchant presses. */
export function newCampaignActionLabel(o: NewCampaignOption): string {
  if (o.state === "connected") return o.key === "linkedin" ? "Boost a post" : "New campaign";
  if (o.state === "reconnect") return "Reconnect";
  if (o.state === "connect") return "Connect";
  return "Not available yet";
}

/** True when ANY ad channel has a connection, even a stale one or one with no manual entry (LinkedIn): "Connect an ad account" would be wrong. */
export function hasAdConnection(integrations: readonly AdsIntegrationRow[]): boolean {
  return ADS_CHANNELS.some((c) => adsChannelConnectionState(integrations, c) !== "absent");
}
