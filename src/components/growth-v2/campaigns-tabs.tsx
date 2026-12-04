"use client";

import { TabsStrip, type TabItem } from "@/components/console";
import { CAMPAIGNS_ROUTE } from "@/lib/growth-v2-nav";

/**
 * The Campaigns tab strip (T4 shell): Campaigns, Audiences, Ad creatives, Tracking. Each tab is a sub-route, so the active one is kept in the
 * address. L5 builds the Campaigns tab; the other three tab pages (L6) render `<CampaignsTabs />` too, so the strip is identical on all four.
 */
export const CAMPAIGNS_TABS: TabItem[] = [
  { key: "campaigns", label: "Campaigns", href: CAMPAIGNS_ROUTE },
  { key: "audiences", label: "Audiences", href: `${CAMPAIGNS_ROUTE}/audiences` },
  { key: "creatives", label: "Ad creatives", href: `${CAMPAIGNS_ROUTE}/creatives` },
  { key: "tracking", label: "Tracking", href: `${CAMPAIGNS_ROUTE}/tracking` },
];

/** Place it directly after `PageHeader`, inside `PageShell`. `counts` puts a number beside a tab when the page has one. */
export function CampaignsTabs({ counts }: { counts?: Partial<Record<(typeof CAMPAIGNS_TABS)[number]["key"], number | string>> }) {
  const tabs = CAMPAIGNS_TABS.map((t) => (counts?.[t.key] !== undefined ? { ...t, count: counts[t.key] } : t));
  return <TabsStrip tabs={tabs} pinnedTitle="Campaigns" label="Campaigns sections" />;
}
