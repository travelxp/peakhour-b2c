"use client";

import { skipToken, useQuery } from "@tanstack/react-query";
import { useAuth } from "@/providers/auth-provider";
import { usePlanDrafts } from "@/components/growth-campaign/use-plan-drafts";
import { useWindow } from "@/components/console/window-picker";
import { useGrowthV2Channels } from "@/lib/api/growth-v2";
import { growthWindow } from "@/lib/growth-console";
import { useAudienceSets } from "@/hooks/use-audience-library";
import { useCreativesSummary } from "@/components/ads/creatives-review-entry";
import { useSignals, useSiteTag } from "@/hooks/use-signals";
import type { CampaignsTabKey } from "./campaigns-tabs";
import type { SignalState } from "@/lib/api/signals";

/**
 * The number each tab of the Campaigns strip carries: audiences in the library, ad creatives waiting to be approved, tags that need a fix.
 * A count whose read is loading or failed is left out (the tab shows no number), never a 0: a quiet tab and an unread one look different.
 * The Campaigns number is read here once for every tab, from the same channels read (same window, same query key) the Campaigns page makes, so on that page it is one request; the
 * page then overrides it with its own list, which also holds the plans waiting for Start and the campaigns read live from Meta and X. The others are small reads of their own
 * (the audiences total, the creatives summary, the two tag reads); the creatives summary and tag reads share a key with their tab pages, the audiences one does not.
 */
/** Where the Campaigns page leaves the number of rows it lists, so every other tab shows the SAME number without listing anything itself. */
/** Under "growth-v2" so every invalidation of the growth reads (a plan started, a campaign changed) marks it stale; the plan mutations also name it. */
export const CAMPAIGNS_COUNT_PREFIX = ["growth-v2", "campaigns-tab-count"] as const;
/** How long a published number is trusted without the page republishing it. */
export const CAMPAIGNS_COUNT_STALE_MS = 60_000;
export const campaignsCountKey = (businessId: string | undefined, window: string, range: unknown) => [...CAMPAIGNS_COUNT_PREFIX, businessId, window, range] as const;

export function useCampaignTabCounts(campaigns?: number): Partial<Record<CampaignsTabKey, number>> {
  const gw = growthWindow(useWindow());
  const channels = useGrowthV2Channels(gw.key, gw.range);
  const { business } = useAuth();
  // The page's own count (every row it lists: the channels, the campaigns read live from Meta and X, the plans waiting). Read, never fetched: with no query function it only subscribes to what the page published.
  const published = useQuery<number>({ queryKey: campaignsCountKey(business?._id, gw.key, gw.range), queryFn: skipToken, staleTime: CAMPAIGNS_COUNT_STALE_MS });
  // Until the page has published (this is another tab), the same rows without the live Meta and X extras: the channels' list and the plans waiting for Start (the plans read is shared with the page).
  const drafts = usePlanDrafts();
  const listed = (published.data !== undefined && !published.isStale ? published.data : undefined) ?? (channels.data && "data" in channels.data && drafts.ready ? channels.data.data.campaigns.length + drafts.drafts.length : undefined);
  const sets = useAudienceSets({ limit: 1 });
  const creatives = useCreativesSummary();
  const signals = useSignals();
  const site = useSiteTag();
  const linkedin = signals.data?.signals.find((s) => s.provider === "linkedin_insight");
  return {
    ...(campaigns !== undefined ? { campaigns } : listed !== undefined ? { campaigns: listed } : {}),
    ...(sets.data && !sets.isError ? { audiences: sets.data.total } : {}),
    ...(creatives.data ? { creatives: creatives.data.awaitingReview } : {}),
    ...(signals.data && site.data ? { tracking: tagFixes(site.data.state, linkedin?.state) } : {}),
  };
}

/** Tags that are not working: the site tag always, the LinkedIn Insight tag when it has been set up. */
export function tagFixes(site: SignalState | undefined, linkedin: SignalState | undefined): number {
  return (site === "firing" ? 0 : 1) + (linkedin === undefined || linkedin === "firing" ? 0 : 1);
}
