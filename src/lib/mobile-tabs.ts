import { GROWTH_HOME } from "@/lib/growth-v2-nav";

/** What the Commerce destination reads as in the bar (MAP A1). Never "Shop". */
export const STORE_LABEL = "Store";

export interface MobileTab {
  key: "home" | "inbox" | "content" | "growth" | "commerce";
  href: string;
  /** Key into PILLAR_COPY for the label and tooltip. */
  copyHref: string;
  /** A shorter label for a crowded bar, used instead of the nav copy's. */
  shortLabel?: string;
  /** Pathname prefixes that light this tab. */
  prefixes: string[];
}

/**
 * The bar's destinations before "More" (Console redesign, MAP A1): Home, Inbox, Content, then Growth, or Store for an org
 * entitled to Commerce, then More. Studio is no longer a cell (it is one tap away under More). The label is "Store", never
 * "Shop"; Commerce orgs read "Store" in the Growth cell, and Growth is then one tap away under More.
 *
 * ★FIVE CELLS: Home, Inbox, Content, Growth or Store, More. At 360px that is 72px a cell, so every label fits at the 12px floor.
 */
export function primaryTabs({
  hasCommerce,
  homeHref,
}: {
  hasCommerce: boolean;
  homeHref: string;
}): MobileTab[] {
  const home: MobileTab = {
    key: "home",
    href: homeHref,
    copyHref: "/dashboard/overview",
    prefixes: [homeHref],
  };
  const fourth: MobileTab = hasCommerce
    ? {
        key: "commerce",
        href: "/dashboard/commerce",
        copyHref: "/dashboard/commerce",
        shortLabel: STORE_LABEL,
        prefixes: ["/dashboard/commerce"],
      }
    : { key: "growth", href: GROWTH_HOME, copyHref: "/dashboard/growth", prefixes: [GROWTH_HOME, "/dashboard/ads"] };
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
    fourth,
  ];
}

const under = (p: string, prefix: string) => p === prefix || p.startsWith(prefix + "/");

export function isTabActive(pathname: string, tab: MobileTab): boolean {
  return tab.prefixes.some((p) => under(pathname, p));
}
