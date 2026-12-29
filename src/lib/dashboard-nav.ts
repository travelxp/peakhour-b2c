import {
  Gauge,
  LayoutDashboard,
  FileText,
  TrendingUp,
  Plug,
  Settings,
  ListChecks,
  Zap,
  MessagesSquare,
  ShoppingBag,
  MapPin,
  Globe,
  HardDrive,
  Palette,
  Users,
  LifeBuoy,
  type LucideIcon,
} from "lucide-react";
import { GET_STARTED_ROUTE, GROWTH_HOME, activeSubHref, growthNav, type MandateState } from "@/lib/growth-v2-nav";
import { PILLAR_COPY, SUB_COPY, pillarLabel, subLabel } from "@/lib/nav-copy";
import {
  CONTENT_CALENDAR,
  CONTENT_COMMENTS,
  CONTENT_CREATE,
  CONTENT_HOME,
  CONTENT_NEEDS_OK,
  CONTENT_PLAN,
  CONTENT_RESULTS,
  CONTENT_LEDGER,
  OLD_COMMENT_HREFS,
  CHANNEL_PAGES,
  CONNECT_A_CHANNEL,
  PLAN_HREFS,
} from "@/lib/content-nav";

/**
 * The dashboard navigation as DATA. It used to live inside dashboard/layout.tsx
 * (a Next layout cannot export it), which left the sidebar, the mobile bar and
 * the tests each unable to see the same list. Nothing here renders: a badge is
 * named by key and the layout maps the key to a component.
 *
 * Labels and descriptions come from nav-copy.ts. Console redesign (MAP A2): four groups, Today, Grow, Store, Account; a
 * pillar's sub-items show only while that pillar is active. The OUTCOMES_HOME funnel regrouping is retired with the old list:
 * the four groups are the grouping now (HOME_ROUTE still reads the flag).
 */

/**
 * What a sidebar count is counting. The layout turns a key into a component; `navBadgeCount` turns it into a number.
 * Pillar counts are hidden while their pillar is active (the page shows the same number itself).
 */
export type NavBadgeKey =
  | "running-jobs"
  | "support-waiting"
  | "studio-shortlist"
  | "inbox"
  | "leads"
  | "content"
  | "content-needs-ok"
  | "content-comments"
  | "studio"
  | "growth"
  | "growth-decisions"
  | "growth-setup"
  | "presence"
  | "presence-requests";

export interface NavSub {
  href: string;
  label: string;
  description?: string;
  matches?: string[];
  badge?: NavBadgeKey;
  /**
   * Set on a page that sits in a collapsible group inside the pillar's list ("Channels"). The sidebar draws such pages together under the group's
   * name and the header crumb names the group between the pillar and the page ("Content › Channels › LinkedIn").
   */
  group?: string;
  /** The channel-catalogue key whose official logo is drawn before the label (Channels group). */
  logo?: string;
  /** The `int_connections.provider` that must hold a connection for the page to be listed (Channels group); the sidebar lists only connected channels. */
  provider?: string;
  /** The group's "+ Connect a channel" entry: always listed, last. */
  add?: boolean;
}

export interface NavItem {
  href: string;
  label: string;
  description?: string;
  icon: LucideIcon;
  badge?: NavBadgeKey;
  /** cfg_features.key; unentitled orgs see the item locked. */
  feature?: string;
  /** Gated pillar the org is not entitled to: leave it out of the sidebar altogether instead of showing it locked (Studio, UX spec U3). */
  hideWhenLocked?: boolean;
  /** Shown in the upgrade drawer when the gated pillar is rendered locked. */
  upsellTagline?: string;
  /** Extra path prefixes that light this pillar (its sub-items' own hrefs always do). */
  matches?: string[];
  subItems?: NavSub[];
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

/** cfg_features.key that turns Studio on for an org. Orgs without it see no Studio in the sidebar or the phone bar. */
export const STUDIO_FEATURE = "studio.nav";

const sub = (href: string, legacy: string, extra?: Partial<NavSub>): NavSub => ({
  href,
  label: subLabel(href, legacy),
  description: SUB_COPY[href]?.description,
  ...extra,
});

const pillar = (
  href: string,
  legacy: string,
  icon: LucideIcon,
  extra?: Partial<NavItem>,
): NavItem => ({
  href,
  label: pillarLabel(href, legacy),
  description: PILLAR_COPY[href]?.description,
  icon,
  ...extra,
});

/**
 * The sub-items that are PAGES of the pillar. The "+ Connect a channel" entry points at another pillar's page (Connected accounts), so it is
 * a link in the list and never decides which pillar or page is active.
 */
export const pageSubs = (subs: readonly NavSub[]): NavSub[] => subs.filter((s) => !s.add);

/** The sidebar group the channel pages sit in. */
export const CHANNELS_GROUP = "Channels";

/**
 * Content's sub-items (MAP A2): Home, Plan, Create, Needs your OK, Comments, Calendar, Results, then one collapsible Channels group
 * (a page for each channel, LinkedIn to Newsletter, listed only while the channel is connected, and "+ Connect a channel"). The
 * pre-redesign pages stay lit under the entry that replaces them (the four planning pages under Plan, the ledger under Results, the
 * old comment pages under Comments, the reuse-set review under Needs your OK).
 */
export function contentSubs(): NavSub[] {
  return [
    sub(CONTENT_HOME, "Home"),
    sub(CONTENT_PLAN, "Plan", { matches: [...PLAN_HREFS] }),
    sub(CONTENT_CREATE, "Create"),
    sub(CONTENT_NEEDS_OK, "Needs your OK", { matches: ["/dashboard/content/repurposed"], badge: "content-needs-ok" }),
    sub(CONTENT_COMMENTS, "Comments", { matches: [...OLD_COMMENT_HREFS], badge: "content-comments" }),
    sub(CONTENT_CALENDAR, "Calendar"),
    sub(CONTENT_RESULTS, "Results", { matches: [CONTENT_LEDGER] }),
    ...CHANNEL_PAGES.map((c) => sub(c.href, c.name, { group: CHANNELS_GROUP, logo: c.key === "beehiiv" ? "email" : c.key, provider: c.provider })),
    { href: CONNECT_A_CHANNEL, label: "Connect a channel", group: CHANNELS_GROUP, add: true },
  ];
}

const SETUP_DESCRIPTIONS: Record<string, string | undefined> = {
  [GROWTH_HOME]: SUB_COPY["/dashboard/growth/start"]?.description,
};

/** Growth sub-items for a mandate state, in the copy's words. */
export function growthSubs(state: MandateState): NavSub[] {
  // Before setup (GM-2) the first entry carries its own words: "Get started" is at the Growth home href, whose copy says "Home".
  return growthNav(state).map((g) =>
    sub(g.href, g.label, {
      matches: g.matches,
      ...(state === "present" ? {} : g.href === GROWTH_HOME ? { label: g.label, description: SETUP_DESCRIPTIONS[g.href] } : {}),
      ...(g.href === `${GROWTH_HOME}/decisions` ? { badge: "growth-decisions" as const } : {}),
      ...(g.href === GET_STARTED_ROUTE && state === "present" ? { badge: "growth-setup" as const } : {}),
    }),
  );
}

/**
 * ★FOUR GROUPS, ONE COLUMN OF THE WEEK: Today (Home, Inbox, Leads), Grow (Content, Studio, Growth), Store (Commerce,
 * Presence, Website), Account (Activity, Connected accounts, Drive, Peaks, Settings). Ask is in the header, not here.
 */
export const PILLAR_NAV: NavGroup[] = [
  {
    label: "Today",
    items: [
      pillar("/dashboard/overview", "Home", LayoutDashboard),
      pillar("/dashboard/inbox", "Inbox", MessagesSquare, {
        badge: "inbox",
        subItems: [
          sub("/dashboard/inbox", "Conversations", { badge: "inbox" }),
          sub("/dashboard/inbox/asks", "What customers ask about"),
          sub("/dashboard/inbox/results", "Support results"),
        ],
      }),
      pillar("/dashboard/leads", "Leads", Users, {
        badge: "leads",
        subItems: [
          sub("/dashboard/leads", "Leads", { badge: "leads" }),
          sub("/dashboard/leads/companies", "Companies paying attention"),
        ],
      }),
    ],
  },
  {
    label: "Grow",
    items: [
      pillar("/dashboard/content", "Content", FileText, { badge: "content", subItems: contentSubs() }),
      pillar("/dashboard/studio", "Studio", Palette, {
        feature: STUDIO_FEATURE,
        hideWhenLocked: true,
        badge: "studio",
        matches: ["/dashboard/studio/library"],
        subItems: [
          sub("/dashboard/studio", "Make", { matches: ["/dashboard/studio/advanced", "/dashboard/studio/library"] }),
          sub("/dashboard/studio/shortlist", "Shortlist", { badge: "studio-shortlist" }),
          sub("/dashboard/studio/learned", "What we've learned"),
        ],
      }),
      pillar(GROWTH_HOME, "Growth", TrendingUp, { badge: "growth", subItems: growthSubs("present") }),
    ],
  },
  {
    label: "Store",
    items: [
      pillar("/dashboard/commerce", "Commerce", ShoppingBag, {
        feature: "commerce.nav",
        upsellTagline: "Autonomous merchandising, inventory and pricing across your storefronts.",
        subItems: [
          sub("/dashboard/commerce", "Home", { matches: ["/dashboard/commerce/channels", "/dashboard/commerce/autopilot"] }),
          sub("/dashboard/commerce/products", "Products", { matches: ["/dashboard/commerce/catalog"] }),
          sub("/dashboard/commerce/stock", "Stock", { matches: ["/dashboard/commerce/inventory"] }),
          sub("/dashboard/commerce/pricing", "Pricing"),
          sub("/dashboard/commerce/offers", "Offers"),
          sub("/dashboard/commerce/orders", "Orders"),
          sub("/dashboard/commerce/rails", "Smart rails"),
          sub("/dashboard/commerce/reviews", "Product reviews"),
          sub("/dashboard/commerce/assistant", "Shopper assistant", { matches: ["/dashboard/commerce/knowledge"] }),
          sub("/dashboard/commerce/carts", "Abandoned carts", { matches: ["/dashboard/commerce/win-back"] }),
          sub("/dashboard/commerce/promos", "Promo messages", { matches: ["/dashboard/commerce/broadcasts"] }),
        ],
      }),
      pillar("/dashboard/presence", "Presence", MapPin, {
        badge: "presence",
        feature: "presence.nav",
        upsellTagline: "Own your Google Business Profile, listings and local reviews from one place.",
        subItems: [
          sub("/dashboard/presence", "Home", { matches: ["/dashboard/presence/edit"] }),
          sub("/dashboard/presence/listing", "Listing"),
          sub("/dashboard/presence/reviews", "Reviews", { matches: ["/dashboard/presence/review-poster"] }),
          sub("/dashboard/presence/requests", "Requests", { badge: "presence-requests" }),
        ],
      }),
      pillar("/dashboard/website/traffic", "Website", Globe, {
        matches: ["/dashboard/website"],
        subItems: [
          sub("/dashboard/website/traffic", "Traffic", { matches: ["/dashboard/insights/analytics"] }),
          sub("/dashboard/website/search", "Google search", { matches: ["/dashboard/insights/search-console"] }),
          sub("/dashboard/website/pages", "Web pages", { matches: ["/dashboard/pages"] }),
        ],
      }),
    ],
  },
  {
    label: "Account",
    items: [
      pillar("/dashboard/activity", "Activity", ListChecks, { badge: "running-jobs", matches: ["/dashboard/tasks"] }),
      pillar("/dashboard/integrations", "Connected accounts", Plug),
      pillar("/dashboard/drive", "Drive", HardDrive),
      pillar("/dashboard/peaks", "Peaks", Zap),
      pillar("/dashboard/support", "Support", LifeBuoy, { badge: "support-waiting" }),
      pillar("/dashboard/settings", "Settings", Settings, {
        subItems: [
          sub("/dashboard/settings", "General"),
          sub("/dashboard/settings/team", "Team"),
          sub("/dashboard/settings/autonomy", "Autonomy"),
          sub("/dashboard/settings/billing", "Billing"),
          // Not drawn in the prototype; kept under Settings (Blueprint).
          sub("/dashboard/settings/preferences", "Preferences"),
          sub("/dashboard/settings/whatsapp", "Peakhour on WhatsApp"),
        ],
      }),
    ],
  },
];

/** NOT `TrendingUp` (Growth's icon in the pillar list): the stub must not be mistaken for it. */
export const GROWTH_HOME_ITEM: NavItem = pillar(GROWTH_HOME, "Growth", Gauge);

/** The navigation. (The OUTCOMES_HOME funnel regrouping is retired: the four groups replace it.) */
export const NAV_GROUPS: NavGroup[] = PILLAR_NAV;

/** Items with their Growth sub-items filled in for the current mandate state. */
export function navGroupsFor(state: MandateState): NavGroup[] {
  return NAV_GROUPS.map((g) => ({
    ...g,
    items: g.items.map((i) => (i.href === GROWTH_HOME ? { ...i, subItems: growthSubs(state) } : i)),
  }));
}

const under = (pathname: string, prefix: string) => pathname === prefix || pathname.startsWith(prefix + "/");

/** True when `pathname` is inside the pillar: its own href, an extra `matches` prefix, or any sub-item's href or matches. */
export function isPillarActive(pathname: string, item: NavItem): boolean {
  if (item.subItems && activeSubHref(pathname, pageSubs(item.subItems)) !== undefined) return true;
  return [item.href, ...(item.matches ?? [])].some((p) => under(pathname, p));
}

/** The pillar a pathname sits in (any pillar, with or without sub-items). Drives the header crumb and which sub-list is open. */
export function activePillar(pathname: string, groups: NavGroup[]): NavItem | undefined {
  const all = groups.flatMap((g) => g.items);
  // The longest matching prefix wins, so /dashboard/growth/campaigns is Growth, not a pillar whose href is a shorter prefix.
  let best: { item: NavItem; len: number } | undefined;
  for (const item of all) {
    const prefixes = [item.href, ...(item.matches ?? []), ...pageSubs(item.subItems ?? []).flatMap((s) => [s.href, ...(s.matches ?? [])])];
    for (const p of prefixes) {
      if (under(pathname, p) && (!best || p.length > best.len)) best = { item, len: p.length };
    }
  }
  return best?.item;
}

/** The multi-page pillar a pathname sits in, if any. */
export function pillarForPath(pathname: string, groups: NavGroup[]): NavItem | undefined {
  return groups
    .flatMap((g) => g.items)
    .find((i) => i.subItems && i.subItems.length > 1 && activeSubHref(pathname, pageSubs(i.subItems)) !== undefined);
}

/**
 * The header crumb for a pathname: `["Content", "Needs your OK"]`, a single part for a pillar's home page or a pillar with no
 * sub-items, `[]` when the path is in no pillar. The last part is drawn bold.
 */
export function crumbFor(pathname: string, groups: NavGroup[]): string[] {
  const item = activePillar(pathname, groups);
  if (!item) return [];
  const subs = pageSubs(item.subItems ?? []);
  const href = subs.length > 0 ? activeSubHref(pathname, subs) : undefined;
  const current = subs.find((s) => s.href === href);
  // A pillar's home page (sub-item "Home", "Get started", or one named like the pillar) reads as the pillar alone.
  if (!current || current.label === item.label || current.label === "Home" || current.label === "Get started") return [item.label];
  // a page in a sub-group names the group between the pillar and itself: Content › Channels › LinkedIn
  if (current.group) return [item.label, current.group, current.label];
  return [item.label, current.label];
}

/**
 * How many a badge counts, from the merged "Needs you" read. `null` means nothing to show (zero or unreadable): a badge is
 * never "0" and never a guess. Pillar counts: Content = drafts and fixes plus comments (queue), Inbox and Leads = their queues.
 */
export type NavBadgeNeeds = { byPillar: Record<string, unknown[]>; needsOkCount?: number | null; needsOkHidden?: true; contentWaiting?: number | null; contentWaitingAtLeast?: boolean; alsoWaitingAtLeast?: { inbox?: true; leads?: true; comments?: true }; presenceReadable?: boolean; alsoWaiting: { inbox: number | null; leads: number | null; comments: number | null }
  /** ★Queues this person does not look after (Settings > Team: `useNeedsYou().alsoWaitingHidden`): their badges are null and their counts are left out of a sum, so a hidden queue's number never shows in the sidebar. */
  alsoWaitingHidden?: ReadonlyArray<string>;
};

export function navBadgeCount(
  key: NavBadgeKey,
  needs: NavBadgeNeeds,
): number | null {
  const n = (v: number | null | undefined) => (v && v > 0 ? v : null);
  const len = (p: string) => needs.byPillar[p]?.length ?? 0;
  const hidden = (q: "inbox" | "leads" | "comments") => needs.alsoWaitingHidden?.includes(q) === true;
  switch (key) {
    case "inbox":
      return hidden("inbox") ? null : n(needs.alsoWaiting.inbox);
    case "leads":
      return hidden("leads") ? null : n(needs.alsoWaiting.leads);
    case "content": {
      // ★a person outside Content has its decisions hidden BY THE API, which sums only the fixes left (count by count, "50+" when capped) into this one number; the nav never counts rows itself
      // The api's ONE content count (the queue plus fixes and other decisions) and the comments. Unreadable (null): no badge, never a number made of the part we have.
      // ★a comments count that could not be read (null) and is not hidden makes the badge unknown: null, never `?? 0` (a partial number shown as the whole)
      if (needs.contentWaiting == null) return null;
      if (!hidden("comments") && needs.alsoWaiting.comments == null) return null;
      return n(needs.contentWaiting + (hidden("comments") ? 0 : needs.alsoWaiting.comments ?? 0));
    }
    case "content-needs-ok":
      // the page's own list length (one count, read from one list). Hidden or without it there is no honest count of drafts: no badge, never a row count.
      return needs.needsOkHidden ? null : n(needs.needsOkCount);
    case "content-comments":
      return hidden("comments") ? null : n(needs.alsoWaiting.comments);
    case "studio":
      return n(len("studio"));
    case "growth":
    case "growth-decisions":
      return n(len("growth"));
    case "presence":
    case "presence-requests": {
      // changes a teammate sent for approval: the api's ONE row (`presence:changes`), whose count is the Requests page's waiting chip. Only an approver is sent it. One change is a plain row (no count): it is 1.
      // Holiday hours are their own row (`presence:holiday-hours`, the same split Do next makes): the badge is the two rows added.
      const rows = presenceChangeRows(needs);
      return n(rows.length ? rows.reduce((t, r) => t + (r.count ?? 1), 0) : null);
    }
    default:
      return null; // running-jobs, support-waiting, studio-shortlist and growth-setup have their own sources
  }
}

const presenceChangeRows = (needs: NavBadgeNeeds): Array<{ count?: number; atLeast?: boolean }> =>
  (needs.byPillar.presence ?? []).filter((r) => ["presence:changes", "presence:holiday-hours"].includes((r as { id?: string }).id ?? "")) as Array<{ count?: number; atLeast?: boolean }>;

/** True when the api said the count behind this badge could not be read: the badge then says so (a "?"), it is never hidden or 0. Only the Presence badges have such a flag today. */
export function navBadgeUnreadable(key: NavBadgeKey, needs: NavBadgeNeeds): boolean {
  return (key === "presence" || key === "presence-requests") && needs.presenceReadable === false;
}

/** True when the number `navBadgeCount` gave is a floor (a source stopped at its cap): the badge reads "50+", never the capped number as if exact. */
export function navBadgeAtLeast(key: NavBadgeKey, needs: NavBadgeNeeds): boolean {
  const hidden = (q: "inbox" | "leads" | "comments") => needs.alsoWaitingHidden?.includes(q) === true;
  switch (key) {
    case "inbox":
      return !hidden("inbox") && needs.alsoWaitingAtLeast?.inbox === true;
    case "leads":
      return !hidden("leads") && needs.alsoWaitingAtLeast?.leads === true;
    case "content":
      return needs.contentWaitingAtLeast === true || (!hidden("comments") && needs.alsoWaitingAtLeast?.comments === true);
    case "content-comments":
      return !hidden("comments") && needs.alsoWaitingAtLeast?.comments === true;
    case "presence":
    case "presence-requests":
      return presenceChangeRows(needs).some((r) => r.atLeast === true);
    default:
      return false;
  }
}
