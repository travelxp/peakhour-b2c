"use client";

import { skipToken, useQuery } from "@tanstack/react-query";
import { useAuth } from "@/providers/auth-provider";
import { usePlanDrafts } from "@/components/growth-campaign/use-plan-drafts";
import { useAudienceSets } from "@/hooks/use-audience-library";
import { useCreativesSummary } from "@/components/ads/creatives-review-entry";
import { useSignals, useSiteTag } from "@/hooks/use-signals";
import type { CampaignsTabKey } from "./campaigns-tabs";
import type { SignalState } from "@/lib/api/signals";

/**
 * The number each tab of the Campaigns strip carries: audiences in the library, ad creatives waiting to be approved, tags that need a fix.
 * A count whose read is loading or failed is left out (the tab shows no number), never a 0: a quiet tab and an unread one look different.
 * The Campaigns number is the one the Campaigns page last published (its own list: the channels' campaigns, the plans waiting for Start and the campaigns read live from Meta and X). Until the page has
 * been opened there is no number: a sub-tab never asks for the full channels read just to draw a badge, and never shows a number that leaves out rows. The others are small reads of their own
 * (the audiences total, the creatives summary, the two tag reads); the creatives summary and tag reads share a key with their tab pages, the audiences one does not.
 */
/** Where the Campaigns page leaves the number of rows it lists, so every other tab shows the SAME number without listing anything itself. */
/** Under "growth-v2" so every invalidation of the growth reads (a plan started, a campaign changed) marks it stale; the plan mutations also name it. */
export const CAMPAIGNS_COUNT_PREFIX = ["growth-v2", "campaigns-tab-count"] as const;
/** Kept for the query options; a published number is never dropped for being old (the page republishes it on every refetch). */
export const CAMPAIGNS_COUNT_STALE_MS = 60_000;
/** ★ONE WINDOW-FREE KEY per business: the Campaigns page publishes only while it is on the default window, so every other tab reads the one number whatever window it is set to. */
export const campaignsCountKey = (businessId: string | undefined) => [...CAMPAIGNS_COUNT_PREFIX, businessId] as const;
/** The window the published number is for: the page's default. A number counted over another window (rows spent in it) is never published. */
export const CAMPAIGNS_COUNT_WINDOW = "30d";

export function useCampaignTabCounts(campaigns?: number): Partial<Record<CampaignsTabKey, number>> {
  const { business } = useAuth();
  // The page's own count (every row it lists: the channels, the campaigns read live from Meta and X, the plans waiting). Read, never fetched: with no query function it only subscribes to what the page published.
  // ★The LAST value the page published stays until the page publishes again (it does on every refetch): a sub-tab never asks for the full channels read just to draw a badge, and never shows a number that leaves out rows.
  const published = useQuery<number>({ queryKey: campaignsCountKey(business?._id), queryFn: skipToken, staleTime: CAMPAIGNS_COUNT_STALE_MS, gcTime: 30 * 60_000 });
  // The plans waiting for Start are rows of that count: when their read failed the number is unknown, so no number (the plans read is the cheap one the page shares).
  const drafts = usePlanDrafts();
  const listed = drafts.isError ? undefined : published.data;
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

/**
 * Tags that need a fix: the site tag always, the LinkedIn Insight tag when it has been set up. ★`not_seen_recently` is INSTALLED (a quiet tag, nobody visited), not a fix: the Tracking table's
 * own "seen" reads it the same way, so the badge and the table cannot disagree.
 */
const INSTALLED: ReadonlyArray<SignalState | undefined> = ["firing", "not_seen_recently"];
export function tagFixes(site: SignalState | undefined, linkedin: SignalState | undefined): number {
  return (INSTALLED.includes(site) ? 0 : 1) + (linkedin === undefined || INSTALLED.includes(linkedin) ? 0 : 1);
}
