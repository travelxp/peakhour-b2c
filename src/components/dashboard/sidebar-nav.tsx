"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useId, useState } from "react";
import { ChevronRight } from "lucide-react";
import {
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
} from "@/components/ui/sidebar";
import { isLookPage, type LookInfo } from "@/lib/support-look";
import { LockedNavItem } from "@/components/dashboard/locked-nav-item";
import { activeSubHref } from "@/lib/growth-v2-nav";
import { isPillarActive, navBadgeAtLeast, navBadgeCount, navBadgeUnreadable, pageSubs, type NavBadgeKey, type NavGroup, type NavSub } from "@/lib/dashboard-nav";
import { useConnectedProviders } from "@/hooks/use-connected-providers";
import { useNeedsYou } from "@/hooks/use-needs-you";
import { useSupportSummary } from "@/hooks/use-support-summary";
import { useGrowthSetupLeft } from "@/hooks/use-growth-setup";
import { useRunningJobCount } from "@/hooks/use-jobs";
import type { NavIntentProps } from "@/hooks/use-nav-intent";

// Only Peakhour support looking at a merchant sees these ("See as merchant").
const ClosedNavItem = dynamic(() => import("@/components/support-look/closed-nav-item").then((m) => m.ClosedNavItem), { ssr: false });
// The channel logos pull the whole channel catalogue (brand marks and icons); they load after first paint so the dashboard floor does not carry them.
const ChannelLogo = dynamic(() => import("@/components/console/channel-logo").then((m) => m.ChannelLogo), {
  ssr: false,
  loading: () => <span aria-hidden className="inline-block size-3.5 shrink-0" />,
});

// Studio's shortlist count: its hooks are only fetched after first paint.
const StudioShortlistBadgeLazy = dynamic(
  () => import("@/components/studio/studio-shortlist-badge").then((m) => m.StudioShortlistBadge),
  { ssr: false },
);

/**
 * A sidebar count that says what it is counting.
 *
 * ★A BARE NUMBER IN A NAV IS A RIDDLE. "Tasks · 3" does not say whether three things are running, three have failed, or three
 * are waiting on the reader. So the digit stays (a glanceable shape, the dark pill of the prototype) and the sentence rides
 * along in `title` for the pointer and in visually-hidden text for the reader. The exact figure goes in both, because "9+" is
 * a display convenience and should never be the only number anyone can get.
 */
export function NavCountBadge({ count, description, atLeast = false, logo, shown }: { count: number; description: string; atLeast?: boolean; logo?: string; shown?: string }) {
  return (
    <span className="ml-auto flex items-center" title={description}>
      <span
        aria-hidden
        className={`flex h-5 min-w-5 items-center justify-center gap-1 rounded-full px-1.5 text-micro font-semibold ${logo ? "border bg-background text-foreground" : "bg-primary text-primary-foreground"}`}
      >
        {/* an app's count carries the app's official logo (never a typed letter); the words for it are in the sr-only description */}
        {logo ? <ChannelLogo channel={logo} size={11} /> : null}
        {shown ?? (count > 9 ? "9+" : atLeast ? `${count}+` : count)}
      </span>
      <span className="sr-only">{description}</span>
    </span>
  );
}

/** What each count counts, in the reader's words. */
export const BADGE_DESCRIPTION: Partial<Record<NavBadgeKey, (n: number) => string>> = {
  inbox: (n) => `${n} ${n === 1 ? "conversation is" : "conversations are"} waiting on you`,
  leads: (n) => `${n} new ${n === 1 ? "lead" : "leads"} to follow up`,
  content: (n) => `${n} ${n === 1 ? "thing" : "things"} waiting in Content: drafts to approve and X mentions to answer`,
  "content-needs-ok": (n) => `${n} ${n === 1 ? "draft is" : "drafts are"} waiting for your OK`,
  "content-comments": (n) => `${n} unread ${n === 1 ? "X mention is" : "X mentions are"} waiting for a reply. Instagram, Facebook and LinkedIn comments are read live on the Comments page and are not in this count`,
  studio: (n) => `${n} ${n === 1 ? "preview is" : "previews are"} waiting in Studio`,
  growth: (n) => `${n} ${n === 1 ? "decision is" : "decisions are"} waiting on you`,
  "growth-decisions": (n) => `${n} ${n === 1 ? "decision is" : "decisions are"} waiting on you`,
  presence: (n) => `${n} ${n === 1 ? "change to your listing is" : "changes to your listing are"} waiting for your approval`,
  "presence-requests": (n) => `${n} ${n === 1 ? "change to your listing is" : "changes to your listing are"} waiting for your approval`,
  "growth-setup": (n) => `${n} ${n === 1 ? "step is" : "steps are"} left before Growth runs properly`,
};

/** A count that comes from the merged Needs you read (inbox, leads, content, studio, growth). */
function NeedsBadge({ badge }: { badge: NavBadgeKey }) {
  const needs = useNeedsYou();
  // ★A count the api could not read says so ("?"), it is never hidden and never 0
  if (navBadgeUnreadable(badge, needs)) return <NavCountBadge count={0} shown="?" description="Waiting changes to your listing could not be read just now" />;
  const count = navBadgeCount(badge, needs);
  if (!count) return null;
  const atLeast = navBadgeAtLeast(badge, needs);
  const said = BADGE_DESCRIPTION[badge]?.(count) ?? `${count} waiting`;
  // ★ The Comments count is X mentions only (owner decision pending on the other channels), so its badge carries the X logo: it must not read as every channel's comments.
  return <NavCountBadge count={count} atLeast={atLeast} logo={badge === "content-comments" ? "x" : undefined} description={atLeast ? `At least ${said}` : said} />;
}

/** GH-home: the Get started count, from the rules the nav already reads. Hidden while unknown and once every step is done. */
function GrowthSetupBadge() {
  const left = useGrowthSetupLeft();
  if (!left) return null;
  return <NavCountBadge count={left} description={BADGE_DESCRIPTION["growth-setup"]?.(left) ?? `${left} steps left`} />;
}

/** A dot (not a number) when Peakhour asked this person something on a ticket. One small read, shared with the Support page. */
export function SupportWaitingDot({ waiting }: { waiting: number }) {
  if (waiting <= 0) return null;
  const description = `Peakhour asked you something on ${waiting === 1 ? "a ticket" : `${waiting} tickets`}: open Support to answer`;
  return (
    <span className="ml-auto flex items-center" title={description}>
      <span aria-hidden className="size-2 rounded-full bg-primary" />
      <span className="sr-only">{description}</span>
    </span>
  );
}

function SupportBadge() {
  const { data } = useSupportSummary();
  return <SupportWaitingDot waiting={data?.waitingOnYou ?? 0} />;
}

/** Badge showing count of running or pending background jobs for this business. */
function RunningJobsBadge() {
  const count = useRunningJobCount();
  if (!count) return null;
  return (
    <NavCountBadge
      count={count}
      description={`${count} ${count === 1 ? "job is" : "jobs are"} running for you right now: open Activity to watch progress. Nothing is waiting on you.`}
    />
  );
}

function renderBadge(key: NavBadgeKey) {
  switch (key) {
    case "running-jobs":
      return <RunningJobsBadge />;
    case "support-waiting":
      return <SupportBadge />;
    case "growth-setup":
      return <GrowthSetupBadge />;
    case "studio-shortlist":
      return <StudioShortlistBadgeLazy Badge={NavCountBadge} />;
    default:
      return <NeedsBadge badge={key} />;
  }
}

/**
 * The Console sidebar body (MAP A2): four groups with their labels, each pillar a link. A pillar with pages inside carries an
 * arrow: the name opens the pillar, the arrow shows its pages without leaving this one. The active pillar opens by itself; one
 * opened with its arrow stays open until it is closed with it. A pillar's own count is hidden while its pages are shown (they
 * carry the same numbers). Gated pillars keep their locked upsell or stay hidden (Studio). Every link is `prefetch={false}`
 * with hover intent.
 */
export function SidebarNav({
  groups,
  pathname,
  features,
  intentProps,
  connectedProviders,
  look,
}: {
  /** Peakhour support is looking: which pages open. Null while that is not known yet, so nothing opens. Left out for everyone else. */
  look?: LookInfo | null;
  groups: NavGroup[];
  pathname: string;
  /** cfg_features keys the org holds. */
  features: string[] | undefined;
  intentProps: (href: string) => NavIntentProps;
  /**
   * The `int_connections.provider` values this business holds a connection for. A page in a sub-group that names a `provider` (the Channels
   * group) is listed only when its provider is here; while this is unknown (still loading, or the read failed) such pages are not listed, and
   * the group's "+ Connect a channel" entry still is. Left out, no channel page is listed.
   */
  connectedProviders?: ReadonlySet<string>;
}) {
  const baseId = useId();
  const current = groups.flatMap((g) => g.items).find((i) => i.subItems && isPillarActive(pathname, i))?.href;
  // What the arrows were last set to, by pillar. Unset means "open while active".
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  // The sub-groups the merchant closed with their arrow (a group is open by default).
  const [closedGroups, setClosedGroups] = useState<Record<string, boolean>>({});
  const [lastCurrent, setLastCurrent] = useState(current);
  const reopen = (href: string | undefined) => setPicked((p) => (href && p[href] === false ? Object.fromEntries(Object.entries(p).filter(([k]) => k !== href)) : p));
  // Entering or leaving a pillar forgets that it was closed, so the pillar you are in always shows its pages on arrival.
  if (current !== lastCurrent) {
    setLastCurrent(current);
    reopen(lastCurrent);
    reopen(current);
  }
  return (
    <SidebarContent role="navigation" aria-label="Dashboard">
      {groups.map((group) => (
        <SidebarGroup key={group.label}>
          <SidebarGroupLabel className="text-micro font-semibold uppercase tracking-[0.09em]">{group.label}</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {group.items.map((item) => {
                // A gated pillar the org is not entitled to renders locked with an upsell, or not at all (Studio).
                if (item.feature && !features?.includes(item.feature)) {
                  if (item.hideWhenLocked) return null;
                  return (
                    <LockedNavItem
                      key={item.href}
                      icon={item.icon}
                      label={item.label}
                      description={item.description}
                      featureKey={item.feature}
                      tagline={item.upsellTagline}
                    />
                  );
                }
                const subItems = look === undefined ? item.subItems : item.subItems?.filter((s) => isLookPage(look, s.href));
                if (look !== undefined && !isLookPage(look, item.href) && !subItems?.length) return <ClosedNavItem key={item.href} icon={item.icon} label={item.label} />;
                const Icon = item.icon;
                const active = isPillarActive(pathname, item);
                const activeSub = subItems ? activeSubHref(pathname, pageSubs(subItems)) : undefined;
                const open = !!subItems && (picked[item.href] ?? active);
                const subId = `${baseId}${item.href}`;
                return (
                  <SidebarMenuItem key={item.href}>
                    <SidebarMenuButton
                      asChild
                      isActive={active && !subItems}
                      tooltip={item.description ? `${item.label}: ${item.description}` : item.label}
                      className={active ? "font-semibold" : undefined}
                    >
                      <Link
                        href={item.href}
                        prefetch={false}
                        {...intentProps(item.href)}
                        title={item.description}
                        onClick={() => reopen(item.href)}
                        aria-current={active && (!subItems || activeSub === item.href) ? "page" : undefined}
                      >
                        <Icon aria-hidden />
                        <span>{item.label}</span>
                        {/* The pillar's count is hidden on its own page and while its pages show theirs. */}
                        {item.badge && !open && (!active || !!subItems) && renderBadge(item.badge)}
                      </Link>
                    </SidebarMenuButton>
                    {subItems && (
                      <SidebarMenuAction
                        type="button"
                        aria-expanded={open}
                        aria-controls={open ? subId : undefined}
                        aria-label={`${item.label} pages`}
                        title={open ? "Hide pages" : "Show pages"}
                        className="text-muted-foreground"
                        onClick={() => setPicked((p) => ({ ...p, [item.href]: !open }))}
                      >
                        <ChevronRight aria-hidden className={open ? "rotate-90 transition-transform motion-reduce:transition-none" : "transition-transform motion-reduce:transition-none"} />
                      </SidebarMenuAction>
                    )}
                    {open && subItems && (
                      <SidebarMenuSub id={subId}>
                        {subItems.filter((s) => !s.group).map((s) => (
                          <SubLink key={s.href} s={s} activeSub={activeSub} intentProps={intentProps} />
                        ))}
                        {[...new Set(subItems.flatMap((s) => (s.group ? [s.group] : [])))].map((name) => {
                          const groupId = `${subId}-${name}`;
                          const members = subItems!.filter((s) => s.group === name);
                          const groupOpen = !closedGroups[`${item.href}:${name}`];
                          return (
                            <SidebarMenuSubItem key={`group-${name}`}>
                              <button
                                type="button"
                                aria-expanded={groupOpen}
                                aria-controls={groupOpen ? groupId : undefined}
                                className="flex w-full items-center gap-1.5 rounded-md px-2 py-1 text-left text-sm text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:outline-2 focus-visible:outline-ring"
                                onClick={() => setClosedGroups((c) => ({ ...c, [`${item.href}:${name}`]: groupOpen }))}
                              >
                                <span>{name}</span>
                                <ChevronRight aria-hidden className={`ml-auto size-3.5 transition-transform motion-reduce:transition-none ${groupOpen ? "rotate-90" : ""}`} />
                              </button>
                              {groupOpen && (
                                <ul id={groupId} className="flex min-w-0 flex-col gap-0.5">
                                  <GroupLinks members={members} override={connectedProviders} activeSub={activeSub} intentProps={intentProps} />
                                </ul>
                              )}
                            </SidebarMenuSubItem>
                          );
                        })}
                      </SidebarMenuSub>
                    )}
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      ))}
    </SidebarContent>
  );
}

/**
 * A group's links: the channels this business is connected to, plus the page you are on (so a channel you have not connected still lights its row) and the
 * "add" entry. The connected set is read here, so the read happens only while the group is on screen and no other dashboard page pays for it; `override` is
 * for a caller that already holds the set.
 */
function GroupLinks({ members, override, activeSub, intentProps }: { members: NavSub[]; override: ReadonlySet<string> | undefined; activeSub: string | undefined; intentProps: (href: string) => NavIntentProps }) {
  return override ? <Links members={members} providers={override} activeSub={activeSub} intentProps={intentProps} /> : <LiveLinks members={members} activeSub={activeSub} intentProps={intentProps} />;
}

function LiveLinks({ members, activeSub, intentProps }: { members: NavSub[]; activeSub: string | undefined; intentProps: (href: string) => NavIntentProps }) {
  const { providers } = useConnectedProviders();
  return <Links members={members} providers={providers} activeSub={activeSub} intentProps={intentProps} />;
}

function Links({ members, providers, activeSub, intentProps }: { members: NavSub[]; providers: ReadonlySet<string> | undefined; activeSub: string | undefined; intentProps: (href: string) => NavIntentProps }) {
  return (
    <>
      {members
        .filter((s) => s.add || !s.provider || providers?.has(s.provider) || s.href === activeSub)
        .map((s) => (
          <SubLink key={s.href} s={s} activeSub={activeSub} intentProps={intentProps} />
        ))}
    </>
  );
}

/** One page link in a pillar's list; a page with a `logo` (a channel) draws its official logo first. The "+ Connect a channel" entry is a plain, quieter link. */
function SubLink({ s, activeSub, intentProps }: { s: NavSub; activeSub: string | undefined; intentProps: (href: string) => NavIntentProps }) {
  return (
    <SidebarMenuSubItem>
      <SidebarMenuSubButton asChild isActive={activeSub === s.href}>
        <Link
          href={s.href}
          prefetch={false}
          {...intentProps(s.href)}
          title={s.description}
          aria-current={activeSub === s.href ? "page" : undefined}
          className={s.add ? "text-muted-foreground" : undefined}
        >
          {s.logo ? (
            <span aria-hidden className="inline-flex shrink-0">
              <ChannelLogo channel={s.logo} size={14} />
            </span>
          ) : null}
          <span>{s.add ? `+ ${s.label}` : s.label}</span>
          {s.badge && renderBadge(s.badge)}
        </Link>
      </SidebarMenuSubButton>
    </SidebarMenuSubItem>
  );
}
