"use client";

import { TabsStrip, type TabItem } from "@/components/console/tabs-strip";
import { CAMPAIGNS_ROUTE } from "@/lib/growth-v2-nav";

export type CampaignsTabKey = "campaigns" | "audiences" | "creatives" | "reports" | "tracking";

/**
 * The Campaigns tab strip (T4 shell): Campaigns, Audiences, Ad creatives, Reports, Tracking. Each tab is a sub-route, so the active one is kept in the
 * address. All five tab pages render `<CampaignsTabs />`, so the strip is identical on each.
 */
export const CAMPAIGNS_TABS: ReadonlyArray<TabItem & { key: CampaignsTabKey }> = [
  { key: "campaigns", label: "Campaigns", href: CAMPAIGNS_ROUTE },
  { key: "audiences", label: "Audiences", href: `${CAMPAIGNS_ROUTE}/audiences` },
  { key: "creatives", label: "Ad creatives", href: `${CAMPAIGNS_ROUTE}/creatives` },
  { key: "reports", label: "Reports", href: `${CAMPAIGNS_ROUTE}/reports` },
  { key: "tracking", label: "Tracking", href: `${CAMPAIGNS_ROUTE}/tracking` },
];

/** Place it directly after `PageHeader`, inside `PageShell`. `counts` puts a number beside a tab when the page has one. */
export function CampaignsTabs({
  counts,
  pinnedTitle = "Campaigns",
}: {
  counts?: Partial<Record<CampaignsTabKey, number | string>>;
  pinnedTitle?: string;
}) {
  const tabs = CAMPAIGNS_TABS.map((t) => (counts?.[t.key] !== undefined ? { ...t, count: counts[t.key] } : t));
  return <TabsStrip tabs={tabs} pinnedTitle={pinnedTitle} label="Campaigns sections" />;
}
