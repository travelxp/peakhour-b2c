import { GROWTH_HOME } from "@/lib/growth-v2-nav";

export interface MobileTab {
  key: "home" | "inbox" | "content" | "growth";
  href: string;
  /** Key into PILLAR_COPY for the label and tooltip. */
  copyHref: string;
  /** A shorter label for a crowded bar, used instead of the nav copy's. */
  shortLabel?: string;
  /** Pathname prefixes that light this tab. */
  prefixes: string[];
}

/**
 * The bar's destinations before "More" (Console redesign, Blueprint section 3): Home, Inbox, Content, Growth, then More.
 * Growth never drops off the bar, for a Commerce org too; Store (Commerce) is one tap away under More, in the full navigation,
 * and is never renamed "Shop". Studio is likewise under More.
 *
 * FIVE CELLS: Home, Inbox, Content, Growth, More. At 360px that is 72px a cell, so every label fits at the 12px floor.
 */
export function primaryTabs({ homeHref }: { homeHref: string }): MobileTab[] {
  const home: MobileTab = {
    key: "home",
    href: homeHref,
    copyHref: "/dashboard/overview",
    prefixes: [homeHref],
  };
  const growth: MobileTab = { key: "growth", href: GROWTH_HOME, copyHref: "/dashboard/growth", prefixes: [GROWTH_HOME, "/dashboard/ads"] };
  const inbox: MobileTab = { key: "inbox", href: "/dashboard/inbox", copyHref: "/dashboard/inbox", prefixes: ["/dashboard/inbox"] };
  return [
    home,
    inbox,
    {
      key: "content",
      href: "/dashboard/content",
      copyHref: "/dashboard/content",
      prefixes: ["/dashboard/content", "/dashboard/strategist", "/dashboard/calendar"],
    },
    growth,
  ];
}

const under = (p: string, prefix: string) => p === prefix || p.startsWith(prefix + "/");

export function isTabActive(pathname: string, tab: MobileTab): boolean {
  return tab.prefixes.some((p) => under(pathname, p));
}
