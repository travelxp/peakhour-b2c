"use client";

import { TabsStrip } from "@/components/console/tabs-strip";

/** The five Plan pages as one tab strip under each page's title (Ideas, By stage, News, Holidays and events, Sources). */
export const PLAN_TABS = [
  { key: "ideas", label: "Ideas", href: "/dashboard/content/plan" },
  { key: "stage", label: "By stage", href: "/dashboard/content/plan/pipeline" },
  { key: "news", label: "News", href: "/dashboard/content/plan/news" },
  { key: "holidays", label: "Holidays and events", href: "/dashboard/content/plan/holidays" },
  { key: "sources", label: "Sources", href: "/dashboard/content/plan/sources" },
];

export function PlanTabs() {
  return <TabsStrip label="Plan sections" pinnedTitle="Plan" tabs={PLAN_TABS} />;
}
