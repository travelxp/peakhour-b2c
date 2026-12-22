"use client";

import { TabsStrip, type TabItem } from "@/components/console/tabs-strip";
import { CAMPAIGNS_ROUTE } from "@/lib/growth-v2-nav";
import { useCampaignTabCounts } from "./use-campaign-tab-counts";

export type CampaignsTabKey = "campaigns" | "audiences" | "creatives" | "reports" | "tracking";

/**
 * The Campaigns tab strip (T4 shell): Campaigns, Audiences, Ad creatives, Tracking, Reports (the order drawn). Each tab is a sub-route, so the active one is kept in the
 * address. All five tab pages render `<CampaignsTabs />`, so the strip is identical on each.
 */
export const CAMPAIGNS_TABS: ReadonlyArray<TabItem & { key: CampaignsTabKey }> = [
  { key: "campaigns", label: "Campaigns", href: CAMPAIGNS_ROUTE },
  { key: "audiences", label: "Audiences", href: `${CAMPAIGNS_ROUTE}/audiences` },
  { key: "creatives", label: "Ad creatives", href: `${CAMPAIGNS_ROUTE}/creatives` },
  { key: "tracking", label: "Tracking", href: `${CAMPAIGNS_ROUTE}/tracking` },
  { key: "reports", label: "Reports", href: `${CAMPAIGNS_ROUTE}/reports` },
];

/**
 * Place it directly after `PageHeader`, inside `PageShell`. The number beside each tab is read here (`useCampaignTabCounts`), so every tab page shows the same strip;
 * `counts` overrides one (the Campaigns page passes the number of campaigns it lists after its own filters are off).
 */
export function CampaignsTabs({
  counts,
  pinnedTitle = "Campaigns",
}: {
  counts?: Partial<Record<CampaignsTabKey, number | string>>;
  pinnedTitle?: string;
}) {
  const read = useCampaignTabCounts();
  const all: Partial<Record<CampaignsTabKey, number | string>> = { ...read, ...counts };
  const tabs = CAMPAIGNS_TABS.map((t) => (all[t.key] !== undefined ? { ...t, count: all[t.key] } : t));
  return <TabsStrip tabs={tabs} pinnedTitle={pinnedTitle} label="Campaigns sections" />;
}
