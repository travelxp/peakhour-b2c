import type { MetaAccountRead } from "@/lib/meta-live-campaigns";
import type { XAccountRead } from "@/lib/x-outside-campaigns";
import type { GoogleCampaign } from "@/lib/api/google-ads";
import type { ManagedCampaign } from "@/lib/api/linkedin-ads";
import type { TikTokCampaignListRow } from "@/lib/api/tiktok-ads";
import { campaignPageHref, type CampaignRow } from "@/lib/growth-console";

/**
 * The Campaigns list without the table's figures: what a merchant still needs when the table cannot be built (no business time zone, so no
 * whole-day window) is to REACH each campaign, to pause it. The name, channel and status are the channel's own; the figures are not shown.
 * ★Only campaigns of enabled ad accounts: the Instagram and Facebook and X reads are of the accounts this business ticked, and the Google and
 * LinkedIn lists are the business's own rows (the api answers for the session's business only).
 */
export interface ClocklessRow {
  key: string;
  platform: CampaignRow["platform"];
  name: string;
  /** Lower-case status word. */
  status: string;
  /** The campaign's own page. */
  href: string;
}

/** A campaign that is over, or was removed: not one a merchant can pause. */
const FINISHED = /^(archived|completed|ended|deleted|removed)$/;

const row = (platform: ClocklessRow["platform"], id: string, name: string, status: string, page: Pick<CampaignRow, "platformCampaignId" | "outside">): ClocklessRow => ({
  key: `${platform}:${id}`,
  platform,
  name,
  status: status.toLowerCase(),
  href: campaignPageHref({ platform, id, ...page }),
});

export function metaClocklessRows(reads: readonly MetaAccountRead[]): ClocklessRow[] {
  return reads.flatMap((r) =>
    r.campaigns
      .filter((c) => !FINISHED.test(c.status.toLowerCase()))
      // `outside` here only carries the ad account into the link (the page opens in it); it does not mark the row as made elsewhere.
      .map((c) => row("meta", c.id, c.name, c.status, { platformCampaignId: c.id, outside: { account: r.account.id, accountName: r.account.name } })),
  );
}

export function xClocklessRows(reads: readonly XAccountRead[]): ClocklessRow[] {
  return reads.flatMap((r) =>
    r.campaigns
      .filter((c) => !FINISHED.test(String(c.status).toLowerCase()))
      .map((c) => row("x", c.id, c.name, String(c.status), { platformCampaignId: c.id, outside: { account: r.account.id, accountName: r.account.name } })),
  );
}

/**
 * Google: includes a campaign with no ad account on file (its page offers Pause only). ★A row Google never confirmed (no `platformCampaignId`) is left out,
 * as the old Google panel's list did: there is nothing in Google to open or pause (the api answers 409 NOT_CREATED_YET).
 */
export function googleClocklessRows(campaigns: readonly GoogleCampaign[]): ClocklessRow[] {
  return campaigns.filter((c) => !!c.platformCampaignId && !c.removedAt && !FINISHED.test(c.status.toLowerCase())).map((c) => row("google_ads", c.id, c.name, c.status, {}));
}

export function linkedinClocklessRows(campaigns: readonly ManagedCampaign[]): ClocklessRow[] {
  return campaigns.filter((c) => !FINISHED.test(String(c.status).toLowerCase())).map((c) => row("linkedin", c._id, c.name, String(c.status), {}));
}

/** TikTok: a row TikTok has not confirmed (`confirmed` false: a create still being settled) has nothing to open or pause yet, so it is left out. */
export function tiktokClocklessRows(campaigns: readonly TikTokCampaignListRow[]): ClocklessRow[] {
  return campaigns.filter((c) => c.confirmed && !FINISHED.test(c.status.toLowerCase())).map((c) => row("tiktok", c.id, c.name, c.status, {}));
}
