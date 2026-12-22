"use client";

import { useAudienceSets } from "@/hooks/use-audience-library";
import { useCreativesSummary } from "@/components/ads/creatives-review-entry";
import { useSignals, useSiteTag } from "@/hooks/use-signals";
import type { CampaignsTabKey } from "./campaigns-tabs";
import type { SignalState } from "@/lib/api/signals";

/**
 * The number each tab of the Campaigns strip carries: audiences in the library, ad creatives waiting to be approved, tags that need a fix.
 * A count whose read is loading or failed is left out (the tab shows no number), never a 0: a quiet tab and an unread one look different.
 * Each read is the one its own tab page makes, so the cache is shared and opening the tab costs nothing more.
 */
export function useCampaignTabCounts(campaigns?: number): Partial<Record<CampaignsTabKey, number>> {
  const sets = useAudienceSets({ limit: 1 });
  const creatives = useCreativesSummary();
  const signals = useSignals();
  const site = useSiteTag();
  const linkedin = signals.data?.signals.find((s) => s.provider === "linkedin_insight");
  return {
    ...(campaigns !== undefined ? { campaigns } : {}),
    ...(sets.data && !sets.isError ? { audiences: sets.data.total } : {}),
    ...(creatives.data ? { creatives: creatives.data.awaitingReview } : {}),
    ...(signals.data && site.data ? { tracking: tagFixes(site.data.state, linkedin?.state) } : {}),
  };
}

/** Tags that are not working: the site tag always, the LinkedIn Insight tag when it has been set up. */
export function tagFixes(site: SignalState | undefined, linkedin: SignalState | undefined): number {
  return (site === "firing" ? 0 : 1) + (linkedin === undefined || linkedin === "firing" ? 0 : 1);
}
