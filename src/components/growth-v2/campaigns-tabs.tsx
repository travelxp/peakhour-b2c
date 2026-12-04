"use client";

import { TabsStrip } from "@/components/console";

export type CampaignsTabKey = "campaigns" | "audiences" | "creatives" | "tracking";

const TABS: ReadonlyArray<{ key: CampaignsTabKey; label: string; href: string }> = [
  { key: "campaigns", label: "Campaigns", href: "/dashboard/growth/campaigns" },
  { key: "audiences", label: "Audiences", href: "/dashboard/growth/campaigns/audiences" },
  { key: "creatives", label: "Ad creatives", href: "/dashboard/growth/campaigns/creatives" },
  { key: "tracking", label: "Tracking", href: "/dashboard/growth/campaigns/tracking" },
];

/**
 * The one tab strip under the Campaigns title: Campaigns, Audiences, Ad creatives and Tracking. Each tab is its own route, so the
 * active tab follows the address. Place it directly after `PageHeader`. `counts` puts a number on a tab when the page has one.
 */
export function CampaignsTabs({ counts, pinnedTitle = "Campaigns" }: { counts?: Partial<Record<CampaignsTabKey, number | string>>; pinnedTitle?: string }) {
  return <TabsStrip label="Campaigns sections" pinnedTitle={pinnedTitle} tabs={TABS.map((t) => ({ ...t, count: counts?.[t.key] }))} />;
}
